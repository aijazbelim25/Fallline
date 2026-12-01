"""Record a short, real FALLLINE browser workflow against an existing server."""
from __future__ import annotations

import argparse
import hashlib
import json
import shutil
import sys
import time
from pathlib import Path
from typing import Any
from urllib.parse import urljoin, urlsplit
from urllib.request import Request, urlopen

try:
    from playwright.sync_api import sync_playwright
except ImportError as exc:
    sync_playwright = None
    PLAYWRIGHT_IMPORT_ERROR = exc
else:
    PLAYWRIGHT_IMPORT_ERROR = None

CORE_MODEL_VERSION = "fallline-rom-1.0.1"
ARTICULATED_MODEL_VERSION = "1.0.3"

CAPTIONS = {
    "launch": "Loading worker-generated challenge baseline",
    "baseline-ready": "Play the observed challenge baseline",
    "repair-running": "Request the finite gear repair",
    "trial-ready": "Replay A and B at one shared time",
    "comparison-replayed": "Export the selected B run",
    "export-verified": "Check B at a narrow viewport",
}
RUNTIME_ERROR_FIELDS = ("page_errors", "console_errors", "blocked_external_requests", "browser_errors")

FIND_RUN_JS = r"""root => {
  const queue = [root], seen = new Set();
  while (queue.length) {
    const value = queue.shift();
    if (!value || typeof value !== 'object' || seen.has(value)) continue;
    seen.add(value);
    if (Array.isArray(value.samples) && value.config && value.id != null) return value;
    if (Array.isArray(value)) queue.push(...value);
    else queue.push(...Object.values(value));
  }
  return null;
}"""


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", default="http://127.0.0.1:4168/", help="existing local FALLLINE server URL")
    parser.add_argument("--timeout-ms", type=int, default=120_000, help="worker/repair readiness timeout")
    parser.add_argument("--out-dir", type=Path, default=Path("reports/demo"), help="output directory (relative to the repository when not absolute)")
    parser.add_argument("--label", choices=("final", "smoke"), default="final", help="artifact label; use smoke for an old-bundle check")
    return parser.parse_args(argv)


def require_local_url(url: str) -> None:
    parts = urlsplit(url)
    if parts.scheme not in {"http", "https"} or parts.hostname not in {"127.0.0.1", "localhost", "::1"}:
        raise ValueError("The demo must use an existing loopback server; external URLs are not allowed.")


def caption_for(phase: str) -> str:
    """Return the short caption for a recorder phase."""
    return CAPTIONS[phase]


def validate_clean_facts(facts: dict[str, Any]) -> None:
    """Fail closed when the browser observed any runtime or network error."""
    problems = [(field, facts.get(field) or []) for field in RUNTIME_ERROR_FIELDS if facts.get(field)]
    if problems:
        details = "; ".join(f"{field}={values[-1]!r}" for field, values in problems)
        raise RuntimeError(f"Browser run was not clean: {details}")


def validate_trial_pair(
    baseline: dict[str, Any], trial: dict[str, Any], baseline_id: str, trial_result: dict[str, Any]
) -> None:
    """Validate that B is a real worker run differing from A only by gear."""
    if trial_result.get("found") is not True:
        raise RuntimeError("The finite gear repair search did not report a found repair.")
    if not isinstance(trial.get("samples"), list) or not trial["samples"]:
        raise RuntimeError("Gear repair did not produce a real trial run with worker samples.")
    if trial.get("id") == baseline_id:
        raise RuntimeError("Repair returned the baseline ID instead of a new trial run.")
    if trial.get("modelVersion") != CORE_MODEL_VERSION:
        raise RuntimeError(f"Unexpected trial model version: {trial.get('modelVersion')!r}")
    changed = sorted(
        key for key in set(baseline.get("config", {})) | set(trial.get("config", {}))
        if baseline.get("config", {}).get(key) != trial.get("config", {}).get(key)
    )
    if changed != ["gearRatio"]:
        raise RuntimeError(f"Gear repair changed unexpected design fields: {changed!r}")
    if trial.get("config", {}).get("impulse") != baseline.get("config", {}).get("impulse"):
        raise RuntimeError("Gear repair changed the original physical impulse.")


def validate_trial_export(payload: dict[str, Any], trial: dict[str, Any]) -> None:
    """Validate downloaded B against the actual worker trial."""
    trial_id = trial["id"]
    if payload.get("id") != trial_id:
        raise RuntimeError(f"Exported B JSON id {payload.get('id')!r} does not match actual trial id {trial_id!r}.")
    if payload.get("config") != trial.get("config"):
        raise RuntimeError("Downloaded B JSON config does not match the actual trial.")
    if (
        not isinstance(payload.get("samples"), list)
        or not payload["samples"]
        or payload["samples"] != trial.get("samples")
    ):
        raise RuntimeError("Downloaded B JSON samples do not exactly match the actual trial.")
    if payload.get("modelVersion") != CORE_MODEL_VERSION:
        raise RuntimeError(f"Unexpected exported core model version: {payload.get('modelVersion')!r}")
    articulated = payload.get("articulated")
    model = articulated.get("model") if isinstance(articulated, dict) else None
    version = model.get("version") if isinstance(model, dict) else None
    if version != ARTICULATED_MODEL_VERSION:
        raise RuntimeError(
            f"Expected exported independent diagnostic version {ARTICULATED_MODEL_VERSION}; got {version!r}."
        )


def make_build_provenance(
    manifest: dict[str, Any], manifest_bytes: bytes, asset_bytes: dict[str, bytes]
) -> dict[str, Any]:
    """Describe and hash the build files actually served by the local server."""
    outputs = manifest.get("outputs")
    if not isinstance(outputs, list) or not outputs:
        raise ValueError("Build manifest has no outputs")
    observed_outputs: list[dict[str, Any]] = []
    build_digest = hashlib.sha256()
    build_digest.update(manifest_bytes)
    for output in sorted(outputs, key=lambda item: item.get("file", "")):
        filename = output.get("file") if isinstance(output, dict) else None
        if not isinstance(filename, str) or not filename or filename.startswith("/") or ".." in Path(filename).parts:
            raise ValueError(f"Unsafe build output path: {filename!r}")
        raw = asset_bytes.get(filename)
        if raw is None:
            raise ValueError(f"Built asset was not served: {filename}")
        declared_bytes = output.get("bytes")
        if declared_bytes is not None and declared_bytes != len(raw):
            raise ValueError(f"Built asset size mismatch for {filename}")
        digest = hashlib.sha256(raw).hexdigest()
        observed_outputs.append({"file": filename, "bytes": len(raw), "sha256": digest})
        build_digest.update(filename.encode("utf-8"))
        build_digest.update(b"\0")
        build_digest.update(raw)
    return {
        "manifest_file": "build-manifest.json",
        "manifest_sha256": hashlib.sha256(manifest_bytes).hexdigest(),
        "build_hash": build_digest.hexdigest(),
        "inputs": manifest.get("inputs", []),
        "outputs": observed_outputs,
    }


def fetch_build_provenance(url: str) -> dict[str, Any]:
    """Fetch the local build manifest and every declared output over HTTP."""
    require_local_url(url)
    base_url = url if url.endswith("/") else f"{url}/"

    def get_bytes(target: str) -> bytes:
        request = Request(target, headers={"Cache-Control": "no-cache"})
        with urlopen(request, timeout=15) as response:
            if response.status != 200:
                raise RuntimeError(f"Local build resource returned HTTP {response.status}: {target}")
            return response.read()

    manifest_bytes = get_bytes(urljoin(base_url, "build-manifest.json"))
    try:
        manifest = json.loads(manifest_bytes.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise RuntimeError("Local build manifest is not valid UTF-8 JSON") from exc
    asset_bytes: dict[str, bytes] = {}
    for output in manifest.get("outputs", []):
        filename = output.get("file") if isinstance(output, dict) else None
        if not isinstance(filename, str) or filename.startswith("/") or ".." in Path(filename).parts:
            raise ValueError(f"Unsafe build output path: {filename!r}")
        asset_bytes[filename] = get_bytes(urljoin(base_url, filename))
    return make_build_provenance(manifest, manifest_bytes, asset_bytes)


def install_captions(page: Any) -> None:
    """Install a minimal overlay so captions are captured inside the browser video."""
    page.evaluate(
        """() => {
          if (document.querySelector('[data-fallline-demo-caption]')) return;
          const style = document.createElement('style');
          style.dataset.falllineDemoCaptionStyle = 'true';
          style.textContent = `[data-fallline-demo-caption] {
            position: fixed; z-index: 2147483647; left: 50%; bottom: 18px;
            transform: translateX(-50%); max-width: min(680px, calc(100vw - 32px));
            padding: 8px 12px; border: 1px solid rgba(255,255,255,.24);
            border-radius: 3px; background: rgba(15,19,22,.92); color: #f2f3ef;
            font: 600 12px/1.35 system-ui, sans-serif; letter-spacing: .02em;
            text-align: center; pointer-events: none; box-shadow: 0 4px 18px rgba(0,0,0,.18);
          }`;
          const caption = document.createElement('div');
          caption.dataset.falllineDemoCaption = 'true';
          caption.setAttribute('role', 'note');
          caption.setAttribute('aria-label', 'Demo instruction');
          document.head.append(style);
          document.body.append(caption);
        }"""
    )


def set_caption(page: Any, phase: str) -> None:
    caption = caption_for(phase)
    page.evaluate(
        """text => {
          const node = document.querySelector('[data-fallline-demo-caption]');
          if (node) node.textContent = text;
        }""",
        caption,
    )
    page.wait_for_timeout(220)


def main() -> int:
    args = parse_args()
    require_local_url(args.url)
    if sync_playwright is None:
        print(f"Playwright is required for recording (use Python 3.12): {PLAYWRIGHT_IMPORT_ERROR}", file=sys.stderr)
        return 2
    repo = Path(__file__).resolve().parents[1]
    out_dir = args.out_dir.expanduser()
    if not out_dir.is_absolute():
        out_dir = repo / out_dir
    raw_video_dir = out_dir / ".recording"
    out_dir.mkdir(parents=True, exist_ok=True)
    raw_video_dir.mkdir(parents=True, exist_ok=True)
    final_video = out_dir / "fallline-demo.webm"
    export_file = out_dir / "fallline-demo-b.json"
    facts_file = out_dir / "fallline-demo-facts.json"

    facts: dict[str, Any] = {
        "url": args.url,
        "artifact_label": args.label,
        "code_versions": {"core": CORE_MODEL_VERSION, "articulated": ARTICULATED_MODEL_VERSION},
        "build_provenance": None,
        "run_ids": {},
        "model_versions": {},
        "page_errors": [],
        "console_errors": [],
        "blocked_external_requests": [],
        "browser_errors": [],
        "export": {
            "file": export_file.name,
            "id_matches_trial": False,
            "config_matches_trial": False,
            "samples_match_trial": False,
        },
        "recording": {
            "file": final_video.name,
            "label": args.label,
            "finalized": False,
            "viewport": {"width": 1440, "height": 900},
        },
        "captions": {
            "mode": "in-browser-overlay",
            "external_subtitles": False,
            "steps": [{"phase": phase, "text": text} for phase, text in CAPTIONS.items()],
        },
        "status": "running",
        "phase": "launch",
    }
    browser = context = page = None
    video_path: Path | None = None
    error: str | None = None
    try:
        facts["build_provenance"] = fetch_build_provenance(args.url)
        facts["phase"] = "provenance-ready"
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(headless=True, args=["--use-angle=swiftshader"])
            context = browser.new_context(
                viewport={"width": 1440, "height": 900},
                record_video_dir=str(raw_video_dir),
                record_video_size={"width": 1440, "height": 900},
                accept_downloads=True,
                service_workers="block",
            )

            def local_only(route: Any) -> None:
                parts = urlsplit(route.request.url)
                if parts.scheme in {"data", "blob"} or (
                    parts.scheme in {"http", "https"}
                    and parts.hostname in {"127.0.0.1", "localhost", "::1"}
                ):
                    route.continue_()
                else:
                    facts["blocked_external_requests"].append(route.request.url)
                    route.abort("blockedbyclient")

            context.route("**/*", local_only)
            page = context.new_page()
            page.on("pageerror", lambda exc: facts["page_errors"].append(str(exc)))
            page.on("console", lambda msg: facts["console_errors"].append(msg.text) if msg.type == "error" else None)
            page.on("crash", lambda: facts["browser_errors"].append("Page crashed"))

            response = page.goto(args.url, wait_until="domcontentloaded", timeout=30_000)
            if response is None or response.status != 200:
                raise RuntimeError(f"Local app did not return HTTP 200 (status={response.status if response else None}).")
            validate_clean_facts(facts)
            install_captions(page)
            set_caption(page, "launch")
            page.wait_for_function(
                """() => {
                  const s = window.__fallline?.getState?.();
                  const run = s?.baseline;
                  return !!run && Array.isArray(run.samples) && run.samples.length > 0 && !!run.config && run.id != null;
                }""",
                timeout=args.timeout_ms,
            )
            validate_clean_facts(facts)
            baseline = page.evaluate("window.__fallline.getState().baseline")
            if page.locator("#case-select").input_value() != "challenge":
                raise RuntimeError("The initial view is not the challenge case.")
            if baseline.get("modelVersion") != CORE_MODEL_VERSION:
                raise RuntimeError(f"Unexpected baseline model version: {baseline.get('modelVersion')!r}")
            if not baseline.get("samples"):
                raise RuntimeError("Challenge baseline has no worker-generated samples.")
            baseline_id = baseline["id"]
            facts["run_ids"]["baseline"] = baseline_id
            facts["model_versions"]["baseline"] = baseline.get("modelVersion")
            facts["baseline"] = {
                "case": "challenge",
                "sample_count": len(baseline["samples"]),
                "terminal_time": baseline.get("terminalTime"),
            }
            facts["phase"] = "baseline-ready"
            set_caption(page, "baseline-ready")
            page.wait_for_timeout(1_200)  # presentation pause after the real baseline is ready
            validate_clean_facts(facts)

            # Seek and play the real baseline briefly before running the repair worker.
            baseline_end = float(baseline.get("terminalTime") or 0)
            if baseline_end <= 0:
                raise RuntimeError("Challenge baseline has no positive timeline.")
            seek_time = baseline_end * 0.25
            page.locator("#time-input").fill(f"{seek_time:.3f}")
            page.locator("#time-input").press("Enter")
            page.wait_for_function(
                "expected => Math.abs(window.__fallline.getState().time - expected) < 0.02",
                arg=seek_time,
                timeout=5_000,
            )
            page.locator("#play").click()
            page.wait_for_function("() => window.__fallline.getState().playing === true", timeout=5_000)
            page.wait_for_timeout(450)
            played_time = float(page.evaluate("window.__fallline.getState().time"))
            if played_time <= seek_time:
                raise RuntimeError("Baseline playback did not advance the real shared time.")
            if page.evaluate("window.__fallline.getState().playing"):
                page.locator("#play").click()
                page.wait_for_function("() => window.__fallline.getState().playing === false", timeout=5_000)
            validate_clean_facts(facts)

            facts["phase"] = "repair-running"
            set_caption(page, "repair-running")
            page.locator("#repair-gear").click()
            page.wait_for_function(
                """() => {
                  const s = window.__fallline?.getState?.();
                  if (s?.repair?.found !== true) return false;
                  const findRun = root => { const q=[root], seen=new Set(); while(q.length) { const x=q.shift(); if(!x||typeof x!=='object'||seen.has(x)) continue; seen.add(x); if(Array.isArray(x.samples)&&x.config&&x.id!=null) return x; q.push(...(Array.isArray(x)?x:Object.values(x))); } return null; };
                  const run = findRun(s.repair) || findRun(s.trial);
                  return !!run && run.samples.length > 0 && !!run.config && run.id != null;
                }""",
                timeout=args.timeout_ms,
            )
            validate_clean_facts(facts)
            state = page.evaluate("window.__fallline.getState()")
            trial_result = state.get("repair") or {}
            trial = page.evaluate(FIND_RUN_JS, trial_result) or page.evaluate(FIND_RUN_JS, state.get("trial"))
            if not isinstance(trial, dict):
                raise RuntimeError("Gear repair did not return a trial run object.")
            validate_trial_pair(baseline, trial, baseline_id, trial_result)
            trial_id = trial["id"]
            facts["run_ids"]["trial_b"] = trial_id
            facts["model_versions"]["trial_b"] = trial.get("modelVersion")
            facts["trial"] = {
                "found": True,
                "kind": trial_result.get("kind"),
                "changed": trial_result.get("changed"),
                "sample_count": len(trial["samples"]),
                "terminal_time": trial.get("terminalTime"),
            }
            facts["phase"] = "trial-ready"
            set_caption(page, "trial-ready")
            page.wait_for_timeout(1_200)  # hold on the actual completed repair result
            validate_clean_facts(facts)

            baseline_end = float(baseline.get("terminalTime") or 0)
            trial_end = float(trial.get("terminalTime") or 0)
            shared_time = min(baseline_end, trial_end) * 0.60
            if shared_time <= 0:
                raise RuntimeError("A/B runs have no positive shared replay interval.")

            def seek_shared_time() -> None:
                page.locator("#time-input").fill(f"{shared_time:.3f}")
                page.locator("#time-input").press("Enter")
                page.wait_for_function(
                    "expected => Math.abs(window.__fallline.getState().time - expected) < 0.02",
                    arg=shared_time,
                    timeout=5_000,
                )

            def replay_view(view: str) -> None:
                page.locator(f'input[name="active-view"][value="{view}"]').check()
                seek_shared_time()
                page.locator("#play").click()
                page.wait_for_function("() => window.__fallline.getState().playing === true", timeout=5_000)
                page.wait_for_timeout(1_350)  # visible replay time for this A/B selector
                if not page.evaluate("window.__fallline.getState().playing"):
                    raise RuntimeError(f"Playback stopped unexpectedly in A/B view {view.upper()}.")
                page.locator("#play").click()
                page.wait_for_function("() => window.__fallline.getState().playing === false", timeout=5_000)

            replay_view("a")
            replay_view("b")
            validate_clean_facts(facts)
            facts["shared_replay"] = {
                "time_seconds": round(shared_time, 3),
                "interval_end_seconds": round(min(baseline_end, trial_end), 3),
                "views_shown": ["A", "B"],
            }
            facts["phase"] = "comparison-replayed"
            set_caption(page, "comparison-replayed")

            page.locator('input[name="active-view"][value="b"]').check()
            with page.expect_download(timeout=15_000) as download_info:
                page.locator("#export-menu-button").click()
                page.locator("#export-json").click()
            download = download_info.value
            download.save_as(str(export_file))
            payload = json.loads(export_file.read_text(encoding="utf-8-sig"))
            validate_trial_export(payload, trial)
            facts["model_versions"]["export_articulated"] = payload["articulated"]["model"]["version"]
            facts["export"].update({
                "id_matches_trial": True,
                "config_matches_trial": True,
                "samples_match_trial": True,
                "id": payload["id"],
                "sample_count": len(payload["samples"]),
            })
            facts["phase"] = "export-verified"
            set_caption(page, "export-verified")

            # Keep B selected while giving the recording a brief narrow-screen view.
            page.set_viewport_size({"width": 390, "height": 844})
            page.wait_for_timeout(1_500)
            if not page.locator('input[name="active-view"][value="b"]').is_checked():
                raise RuntimeError("B view was not retained at the narrow viewport.")
            facts["recording"]["narrow_viewport"] = {"width": 390, "height": 844, "active_view": "B"}
            page.wait_for_timeout(900)
            page.set_viewport_size({"width": 1440, "height": 900})
            page.wait_for_timeout(800)

            validate_clean_facts(facts)
            facts["status"] = "pass"

            page.close()
            video_path = Path(page.video.path())
            context.close()
            context = None
            browser.close()
            browser = None
            if not video_path.is_file() or video_path.stat().st_size == 0:
                raise RuntimeError("Playwright did not produce a non-empty WebM recording.")
            shutil.copy2(video_path, final_video)
            facts["recording"].update({
                "bytes": final_video.stat().st_size,
                "duration_source": "Playwright Chromium recording",
                "finalized": True,
            })
            for raw_file in raw_video_dir.glob("*.webm"):
                raw_file.unlink(missing_ok=True)
            raw_video_dir.rmdir()

    except Exception as exc:
        error = f"{type(exc).__name__}: {exc}"
        facts["status"] = "fail"
        facts["error"] = error
    finally:
        try:
            if page is not None and not page.is_closed():
                page.close()
        except Exception:
            pass
        try:
            if context is not None:
                context.close()
        except Exception:
            pass
        try:
            if browser is not None:
                browser.close()
        except Exception:
            pass
        if error is not None:
            candidates = sorted(raw_video_dir.glob("*.webm"), key=lambda item: item.stat().st_mtime)
            if candidates:
                video_path = candidates[-1]
        if error is not None and video_path and video_path.is_file() and not final_video.exists():
            facts["recording"]["incomplete_bytes"] = video_path.stat().st_size
            facts["recording"]["status"] = "incomplete"

        facts["finished_at_unix"] = round(time.time(), 3)
        facts_file.write_text(json.dumps(facts, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        try:
            if raw_video_dir.exists() and not any(raw_video_dir.iterdir()):
                raw_video_dir.rmdir()
        except OSError:
            pass

    if error:
        print(error, file=sys.stderr)
        print(f"Facts: {facts_file}", file=sys.stderr)
        return 1
    print(json.dumps({
        "status": facts["status"],
        "video": str(final_video),
        "export": str(export_file),
        "facts": str(facts_file),
        "run_ids": facts["run_ids"],
        "model_versions": facts["model_versions"],
        "page_errors": facts["page_errors"],
    }, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
