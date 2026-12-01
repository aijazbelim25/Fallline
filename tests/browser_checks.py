"""Cross-browser acceptance checks for the real FALLLINE application.

Run from the repository root with Python 3.12 and the Playwright browser
installations used by the project:
    py -3.12 tests/browser_checks.py --url http://127.0.0.1:4168 \
        --engines chromium,firefox,webkit --out reports/browser

No application state or telemetry is fabricated. A report is written even when
an engine fails; a failed or errored engine makes the process exit nonzero.
"""
from __future__ import annotations

import argparse
import csv
import json
import math
import sys
import time
import traceback
from pathlib import Path
from typing import Any
from urllib.parse import urlsplit, urlunsplit

try:
    from playwright.sync_api import Browser, Page, Playwright, sync_playwright
except ImportError as exc:  # Give a useful CLI failure instead of a traceback.
    print(f"Playwright for this Python interpreter is required: {exc}", file=sys.stderr)
    raise SystemExit(2) from exc

VIEWPORTS: tuple[tuple[int, int], ...] = (
    (1440, 900), (1366, 768), (1024, 768), (768, 1024), (390, 844), (320, 568)
)
CASE_VALUES = ("challenge", "gentle", "negative", "quiet")
RUN_SNAPSHOT_JS = r"""() => {
  const state = window.__fallline?.getState?.();
  if (!state || typeof state !== 'object') return null;
  const findRun = (root) => {
    const queue = [root];
    const seen = new Set();
    while (queue.length) {
      const value = queue.shift();
      if (!value || typeof value !== 'object' || seen.has(value)) continue;
      seen.add(value);
      if (Array.isArray(value.samples) && value.config && value.id != null) return value;
      if (Array.isArray(value)) queue.push(...value);
      else for (const key of Object.keys(value)) queue.push(value[key]);
    }
    return null;
  };
  const sampleKeys = [
    't','x','v','xi','copCommand','cop','stanceFoot','swingFoot','swingHeight',
    'phase','ankleMoment','fx','fz','frictionMargin','reachMargin','captureMargin',
    'motorRequired','motorAvailable','motorSpeed','motorUtilization'
  ];
  const snapRun = (root) => {
    const run = findRun(root);
    if (!run) return null;
    const indices = [...new Set([0, Math.floor((run.samples.length - 1) / 2), run.samples.length - 1])];
    return {
      id: run.id, modelVersion: run.modelVersion, config: run.config,
      status: run.status, certificate: run.certificate, settled: run.settled,
      terminalTime: run.terminalTime, plan: run.plan, search: run.search,
      sampleCount: run.samples.length,
      samples: indices.map(index => ({index, values: Object.fromEntries(
        sampleKeys.filter(key => Object.prototype.hasOwnProperty.call(run.samples[index] || {}, key))
          .map(key => [key, run.samples[index][key]])
      )})),
      firstSample: run.samples[0] || null,
      lastSample: run.samples[run.samples.length - 1] || null,
      events: Array.isArray(run.events) ? run.events : []
    };
  };
  const trialRun = snapRun(state.trial);
  const repair = state.repair?.run?.id === trialRun?.id ? state.repair : state.trial;
  const trialMeta = repair && typeof repair === 'object' ? {
    found: repair.found, kind: repair.kind,
    changed: repair.changed, config: repair.config
  } : {};
  return {
    baseline: snapRun(state.baseline), trial: state.trial && typeof state.trial === 'object' ? {...trialMeta, run: trialRun} : null,
    time: state.time, playing: state.playing, dirty: state.dirty,
    renderMode: state.renderMode
  };
}"""
RAF_COUNTER_JS = r"""(() => {
  const nativeRequest = window.requestAnimationFrame.bind(window);
  let invoked = 0;
  window.__falllineRafCount = () => invoked;
  window.requestAnimationFrame = callback => nativeRequest(timestamp => {
    invoked += 1;
    callback(timestamp);
  });
})();"""
DISABLE_WEBGL_JS = r"""(() => {
  const original = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function(type, ...args) {
    const normalized = String(type).toLowerCase();
    if (normalized === 'webgl' || normalized === 'webgl2' || normalized === 'experimental-webgl') return null;
    return original.call(this, type, ...args);
  };
})();"""


class EngineReport:
    def __init__(self, name: str) -> None:
        self.name = name
        self.assertions: list[dict[str, Any]] = []
        self.screenshots: list[str] = []
        self.console: list[dict[str, Any]] = []
        self.network: list[dict[str, Any]] = []
        self.errors: list[str] = []
        self.failures: list[str] = []
        self.status = "error"
        self.started_at = time.time()

    def check(self, name: str, passed: bool, detail: str = "") -> bool:
        passed = bool(passed)
        self.assertions.append({"name": name, "status": "pass" if passed else "fail", "detail": detail})
        if not passed:
            self.failures.append(name + (f": {detail}" if detail else ""))
        return passed

    def finish(self) -> dict[str, Any]:
        if self.errors:
            self.status = "error"
        elif self.failures:
            self.status = "fail"
        else:
            self.status = "pass"
        return {
            "engine": self.name, "status": self.status,
            "assertions": self.assertions, "failures": self.failures,
            "errors": self.errors, "screenshots": self.screenshots,
            "console": self.console, "network": self.network,
            "duration_seconds": round(time.time() - self.started_at, 3),
        }


def safe_text(value: Any) -> str:
    try:
        return json.dumps(value, ensure_ascii=False, sort_keys=True, default=str)
    except Exception:
        return repr(value)


def compact_json_value(value: Any) -> Any:
    """Return JSON-safe data or a short diagnostic if page state is malformed."""
    try:
        return json.loads(json.dumps(value, allow_nan=False))
    except (TypeError, ValueError):
        return {"unserializable": repr(value)}


def wait_for_run(page: Page, timeout_ms: int = 45000) -> dict[str, Any]:
    page.wait_for_function(
        """() => {
          const s = window.__fallline?.getState?.();
          if (!s || !s.baseline) return false;
          const walk = (root, seen = new Set()) => {
            if (!root || typeof root !== 'object' || seen.has(root)) return null;
            seen.add(root);
            if (Array.isArray(root.samples) && root.config && root.id != null) return root;
            for (const value of Array.isArray(root) ? root : Object.values(root)) {
              const found = walk(value, seen);
              if (found) return found;
            }
            return null;
          };
          const run = walk(s.baseline);
          return !!run && Array.isArray(run.samples) && run.samples.length > 0;
        }""",
        timeout=timeout_ms,
    )
    state = page.evaluate(RUN_SNAPSHOT_JS)
    if not isinstance(state, dict) or not isinstance(state.get("baseline"), dict):
        raise RuntimeError("window.__fallline.getState() did not expose a run with config and samples")
    return compact_json_value(state)


def wait_for_baseline_id(page: Page, previous_id: Any, timeout_ms: int = 45000) -> dict[str, Any]:
    page.wait_for_function(
        """previous => {
          const s = window.__fallline?.getState?.();
          const find = root => {
            if (!root || typeof root !== 'object') return null;
            if (Array.isArray(root.samples) && root.config && root.id != null) return root;
            for (const value of Array.isArray(root) ? root : Object.values(root)) {
              const got = find(value); if (got) return got;
            }
            return null;
          };
          const run = find(s?.baseline);
          return !!run && run.id !== previous;
        }""",
        arg=previous_id, timeout=timeout_ms,
    )
    return compact_json_value(page.evaluate(RUN_SNAPSHOT_JS))


def select_case_and_wait(page: Page, case: str) -> dict[str, Any]:
    """Capture the current run before selection so old results cannot satisfy the wait."""
    previous = wait_for_run(page)["baseline"]["id"]
    page.locator("#case-select").select_option(case)
    return wait_for_baseline_id(page, previous)


def local_url_with_renderer(url: str, renderer: str) -> str:
    parts = urlsplit(url)
    query = [item for item in parts.query.split("&") if item and not item.startswith("renderer=")]
    query.append("renderer=" + renderer)
    return urlunsplit((parts.scheme, parts.netloc, parts.path, "&".join(query), parts.fragment))


def validate_diagnostic_run(report: EngineReport, run: Any, label: str) -> None:
    ok = isinstance(run, dict)
    report.check(f"{label}: diagnostic run exists", ok, "missing run/config/sample diagnostics" if not ok else "")
    if not ok:
        return
    report.check(f"{label}: run id", isinstance(run.get("id"), (str, int)) and bool(str(run.get("id"))))
    config = run.get("config")
    report.check(f"{label}: full configuration", isinstance(config, dict) and len(config) >= 10)
    samples = run.get("samples")
    first = run.get("firstSample")
    last = run.get("lastSample")
    count = run.get("sampleCount")
    report.check(f"{label}: generated samples", isinstance(count, int) and count > 0 and isinstance(samples, list) and bool(samples))
    if isinstance(first, dict) and isinstance(last, dict):
        t0, t1 = first.get("t"), last.get("t")
        report.check(f"{label}: sample timeline", isinstance(t0, (int, float)) and isinstance(t1, (int, float)) and t1 >= t0)
        report.check(f"{label}: finite sample values", all(
            value is None or isinstance(value, (str, bool)) or (isinstance(value, (int, float)) and math.isfinite(value))
            for sample in (first, last) for value in sample.values()
        ))


def _walk_json(value: Any):
    stack = [value]
    while stack:
        item = stack.pop()
        if isinstance(item, dict):
            yield item
            stack.extend(item.values())
        elif isinstance(item, list):
            stack.extend(item)


def find_exported_run(payload: Any, expected_id: Any) -> dict[str, Any] | None:
    """Find a real run in a clearly identifiable JSON export wrapper."""
    for item in _walk_json(payload):
        if (item.get("id") == expected_id and isinstance(item.get("config"), dict)
                and isinstance(item.get("samples"), list)):
            return item
    return None


def compare_export(report: EngineReport, diagnostic: dict[str, Any], payload: Any) -> None:
    run = find_exported_run(payload, diagnostic.get("id"))
    report.check("JSON export contains diagnostic run", run is not None,
                 "no object has the exact current run id, config, and sample list")
    if run is None:
        return
    report.check("JSON export configuration matches", run.get("config") == diagnostic.get("config"))
    count = diagnostic.get("sampleCount")
    report.check("JSON export sample count matches", len(run["samples"]) == count,
                 f"diagnostic={count}, export={len(run['samples'])}")
    all_samples = run["samples"]
    for row in diagnostic.get("samples", []):
        idx = row.get("index")
        sample = all_samples[idx] if isinstance(idx, int) and 0 <= idx < len(all_samples) else None
        matches = isinstance(sample, dict)
        if matches:
            for key, expected in row.get("values", {}).items():
                actual = sample.get(key)
                if isinstance(expected, (int, float)) and not isinstance(expected, bool):
                    matches = matches and isinstance(actual, (int, float)) and math.isclose(actual, expected, rel_tol=1e-10, abs_tol=1e-10)
                else:
                    matches = matches and actual == expected
        report.check(f"JSON export sample[{idx}] matches diagnostics", matches)


def check_accessibility_geometry(page: Page, report: EngineReport, viewport: tuple[int, int]) -> None:
    width, height = viewport
    result = page.evaluate("""() => {
      const de = document.documentElement, body = document.body;
      const badLabels = [...document.querySelectorAll('input,select,textarea')]
        .filter(el => {
          if (el.type === 'hidden' || el.disabled || el.offsetParent === null) return false;
          const labelled = (el.labels && el.labels.length > 0) || el.hasAttribute('aria-label') ||
            (el.getAttribute('aria-labelledby') || '').trim().length > 0;
          return !labelled;
        }).map(el => `${el.tagName.toLowerCase()}#${el.id || '(no id)'}`);
      const primary = [...document.querySelectorAll('.button-primary')]
        .filter(el => el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden')
        .map(el => ({id: el.id || el.textContent.trim(), width: el.getBoundingClientRect().width,
                    height: el.getBoundingClientRect().height}));
      return {viewportWidth: innerWidth, rootWidth: de.clientWidth, rootScrollWidth: de.scrollWidth,
        bodyScrollWidth: body.scrollWidth, badLabels, primary};
    }""")
    no_overflow = result.get("rootScrollWidth", width + 1) <= width and result.get("bodyScrollWidth", width + 1) <= width
    report.check(f"responsive {width}x{height}: no document horizontal overflow", no_overflow,
                 safe_text({k: result.get(k) for k in ("rootWidth", "rootScrollWidth", "bodyScrollWidth")}))
    report.check(f"responsive {width}x{height}: visible inputs have labels", not result.get("badLabels"), safe_text(result.get("badLabels")))
    undersized = [item for item in result.get("primary", []) if item["width"] < 44 or item["height"] < 44]
    report.check(f"responsive {width}x{height}: primary targets at least 44x44", not undersized, safe_text(undersized))


def attach_page_logging(page: Page, report: EngineReport) -> None:
    def on_console(message) -> None:
        entry = {"type": message.type, "text": message.text}
        report.console.append(entry)
    def on_page_error(error) -> None:
        report.console.append({"type": "pageerror", "text": str(error)})
    def on_request_failed(request) -> None:
        report.network.append({"url": request.url, "action": "request-failed", "failure": request.failure})
    page.on("console", on_console)
    page.on("pageerror", on_page_error)
    page.on("requestfailed", on_request_failed)


def check_paused_animation(page: Page, report: EngineReport, label: str = "paused startup") -> None:
    page.wait_for_timeout(700)
    counts = page.evaluate("""() => ({count: window.__falllineRafCount?.() ?? null,
      state: window.__fallline?.getState?.() ? {playing: window.__fallline.getState().playing} : null})""")
    first = counts.get("count")
    page.wait_for_timeout(700)
    later = page.evaluate("window.__falllineRafCount?.() ?? null")
    paused = not (counts.get("state") or {}).get("playing", True)
    no_loop = isinstance(first, int) and isinstance(later, int) and (later - first) <= 1
    report.check(f"{label}: paused state does not schedule a presentation loop", paused and no_loop,
                 safe_text({"before": first, "after": later, "playing": paused is False}))


def check_canvas_2d(page: Page, report: EngineReport, label: str) -> None:
    state = page.evaluate(RUN_SNAPSHOT_JS)
    mode = state.get("renderMode") if isinstance(state, dict) else None
    note_visible = page.locator("#scene-fallback-note").is_visible()
    evidence = page.locator("#robot-canvas").evaluate("""canvas => {
      try {
        const ctx = canvas.getContext('2d'); if (!ctx || !canvas.width || !canvas.height) return {ok:false, pixels:0};
        const image = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
        let pixels = 0;
        for (let i = 0; i < image.length; i += 4) {
          if (image[i + 3] > 0 && (image[i] < 220 || image[i + 1] < 220 || image[i + 2] < 220)) pixels++;
        }
        return {ok:true, pixels};
      } catch (error) { return {ok:false, pixels:0, error:String(error)}; }
    }""")
    mode_is_2d = isinstance(mode, str) and ("2d" in mode.lower() or "fallback" in mode.lower())
    report.check(f"{label}: diagnostics identify 2D/fallback render mode", mode_is_2d, str(mode))
    report.check(f"{label}: generated fallback notice visible", note_visible)
    report.check(f"{label}: canvas contains generated 2D drawing", evidence.get("ok") and evidence.get("pixels", 0) > 8, safe_text(evidence))
    if isinstance(state, dict):
        validate_diagnostic_run(report, state.get("baseline"), f"{label}: real worker output")


def assert_repair(report: EngineReport, before: dict[str, Any], after: dict[str, Any], field: str, label: str) -> None:
    result = after.get("trial") if isinstance(after, dict) else None
    trial_run = result.get("run") if isinstance(result, dict) else None
    report.check(f"{label}: repair result exists", isinstance(result, dict))
    if not isinstance(result, dict):
        return
    report.check(f"{label}: finite candidate search found a repair", result.get("found") is True, safe_text({k: result.get(k) for k in ("kind", "found", "changed")}))
    report.check(f"{label}: repair returned worker run samples", isinstance(trial_run, dict) and trial_run.get("sampleCount", 0) > 0)
    if not isinstance(trial_run, dict):
        return
    original_config = before.get("baseline", {}).get("config", {})
    repaired_config = trial_run.get("config", {})
    keys = set(original_config) | set(repaired_config)
    changed_keys = sorted(key for key in keys if original_config.get(key) != repaired_config.get(key))
    report.check(f"{label}: only {field} changes", changed_keys == [field], safe_text(changed_keys))
    report.check(f"{label}: physical impulse is preserved", repaired_config.get("impulse") == original_config.get("impulse"),
                 f"before={original_config.get('impulse')}, after={repaired_config.get('impulse')}")
    report.check(f"{label}: worker returned actual samples", trial_run.get("sampleCount", 0) > 0)
    if result.get("changed") is not None:
        changed = result.get("changed")
        report.check(f"{label}: repair changed metadata agrees", isinstance(changed, list) and len(changed) == 1 and changed[0].get("field") == field)


def run_engine(playwright: Playwright, engine_name: str, url: str, out_dir: Path) -> dict[str, Any]:
    report = EngineReport(engine_name)
    browser: Browser | None = None
    context = None
    try:
        engine = getattr(playwright, engine_name)
        launch_args: dict[str, Any] = {"headless": True}
        if engine_name == "chromium":
            # SwiftShader gives headless Chromium a deterministic software WebGL path.
            launch_args["args"] = ["--use-angle=swiftshader"]
        browser = engine.launch(**launch_args)
        context = browser.new_context(
            viewport={"width": 1440, "height": 900},
            accept_downloads=True,
            service_workers="block",
        )

        def guard_route(route) -> None:
            request_url = route.request.url
            parsed = urlsplit(request_url)
            scheme = parsed.scheme.lower()
            host = (parsed.hostname or "").lower()
            allowed = scheme in ("blob", "data") or (scheme in ("http", "https") and host in ("localhost", "127.0.0.1", "::1"))
            report.network.append({"url": request_url, "action": "allowed-local" if allowed else "blocked-external"})
            if allowed:
                route.continue_()
            else:
                route.abort("blockedbyclient")
        context.route("**/*", guard_route)

        def guard_websocket(websocket_route) -> None:
            ws_url = websocket_route.url
            parsed = urlsplit(ws_url)
            host = (parsed.hostname or "").lower()
            allowed = parsed.scheme.lower() in ("ws", "wss") and host in ("localhost", "127.0.0.1", "::1")
            report.network.append({"url": ws_url, "action": "allowed-local-websocket" if allowed else "blocked-external-websocket"})
            if allowed:
                websocket_route.connect_to_server()
            else:
                websocket_route.close(code=1008, reason="FALLLINE browser test blocks external network")
        context.route_web_socket("**/*", guard_websocket)

        page = context.new_page()
        attach_page_logging(page, report)
        page.add_init_script(RAF_COUNTER_JS)
        response = page.goto(url, wait_until="domcontentloaded", timeout=30000)
        report.check("application responds locally", response is not None and response.status == 200,
                     f"status={response.status if response else 'no response'}")
        state = wait_for_run(page)
        validate_diagnostic_run(report, state.get("baseline"), "initial baseline")
        report.check("initial replay is paused", state.get("playing") is False, str(state.get("playing")))
        report.check("clean initial run does not show stale-draft banner", not page.locator('#stale-banner').is_visible())
        initial_status = page.locator('#scene-status').inner_text()
        if state.get('baseline', {}).get('status') == 'model-invalid':
            report.check("validity-guard outcome is named as a timed guard stop, not an invalid model", 'guard stop' in initial_status.lower() and ' s' in initial_status, initial_status)
        check_paused_animation(page, report)

        # Resize the real rendered application at each release-gate viewport.
        for width, height in VIEWPORTS:
            page.set_viewport_size({"width": width, "height": height})
            page.wait_for_timeout(120)
            check_accessibility_geometry(page, report, (width, height))
            screenshot = out_dir / f"{engine_name}_{width}x{height}.png"
            page.screenshot(path=str(screenshot), full_page=False, animations="disabled")
            report.screenshots.append(str(screenshot))
        report.check("all requested responsive viewports captured", len(report.screenshots) == len(VIEWPORTS),
                     f"expected={len(VIEWPORTS)}, actual={len(report.screenshots)}")
        page.set_viewport_size({"width": 1440, "height": 900})

        # Exercise the actual case selector and confirm distinct computed runs/configs.
        case_runs: dict[str, dict[str, Any]] = {"challenge": state}
        for case in CASE_VALUES:
            if case == "challenge":
                continue
            case_state = select_case_and_wait(page, case)
            case_runs[case] = case_state
            validate_diagnostic_run(report, case_state.get("baseline"), f"case {case}")
        case_ids = [case_runs[c].get("baseline", {}).get("id") for c in CASE_VALUES]
        report.check("all four named cases computed distinct run IDs", len(CASE_VALUES) == 4 and all(case_ids) and len(set(case_ids)) == 4, safe_text(case_ids))
        impulses = {case: case_runs[case].get("baseline", {}).get("config", {}).get("impulse") for case in CASE_VALUES}
        report.check("case configs reflect positive challenge, gentler impulse, negative and zero", 
                     isinstance(impulses.get("challenge"), (int, float)) and impulses["challenge"] > 0
                     and isinstance(impulses.get("gentle"), (int, float)) and 0 < impulses["gentle"] < impulses["challenge"]
                     and isinstance(impulses.get("negative"), (int, float)) and impulses["negative"] < 0
                     and impulses.get("quiet") == 0, safe_text(impulses))

        # Return to challenge before time, input, export, and intervention checks.
        state = select_case_and_wait(page, "challenge")
        baseline = state["baseline"]
        end_time = baseline.get("terminalTime")
        report.check("challenge has finite positive replay end", isinstance(end_time, (int, float)) and math.isfinite(end_time) and end_time > 0, str(end_time))
        if not isinstance(end_time, (int, float)) or not math.isfinite(end_time) or end_time <= 0:
            end_time = 1.0  # Keep later checks runnable; the positive-end assertion remains failed.

        # Native keyboard seek via the range control and numeric timestamp entry.
        slider = page.locator("#time")
        slider.focus()
        page.keyboard.press("End")
        page.wait_for_timeout(120)
        at_end = page.evaluate(RUN_SNAPSHOT_JS)
        end_seek_ok = isinstance(at_end, dict) and isinstance(at_end.get("time"), (int, float)) and at_end["time"] >= end_time - max(0.01, end_time * 0.01)
        report.check("native keyboard End seeks to replay end", end_seek_ok, safe_text(at_end.get("time") if isinstance(at_end, dict) else None))
        timestamp = page.locator("#time-input")
        target_time = end_time * 0.37
        timestamp.fill(f"{target_time:.6f}")
        timestamp.press("Enter")
        page.wait_for_timeout(100)
        after_numeric_seek = page.evaluate(RUN_SNAPSHOT_JS)
        numeric_time = after_numeric_seek.get("time") if isinstance(after_numeric_seek, dict) else None
        report.check("numeric timestamp entry seeks shared state", isinstance(numeric_time, (int, float)) and math.isclose(numeric_time, target_time, rel_tol=0, abs_tol=0.01),
                     f"expected={target_time}, actual={numeric_time}")

        # Playback is real and is observed reaching its terminal time before restart.
        page.locator("#restart").click()
        page.wait_for_function("() => { const s=window.__fallline?.getState?.(); return s && s.playing === false && s.time <= 0.01; }", timeout=5000)
        page.locator("#play").click()
        page.wait_for_function(
            """end => { const s=window.__fallline?.getState?.(); return s && s.playing === false && Number.isFinite(s.time) && s.time >= end - Math.max(0.015, end*0.01); }""",
            arg=end_time, timeout=max(15000, int(end_time * 5000)),
        )
        ended = page.evaluate(RUN_SNAPSHOT_JS)
        report.check("playback reaches end and stops", isinstance(ended, dict) and ended.get("playing") is False and ended.get("time", 0) >= end_time - max(0.015, end_time * 0.01))
        page.locator("#restart").click()
        page.wait_for_function("() => { const s=window.__fallline?.getState?.(); return s && s.playing === false && s.time <= 0.01; }", timeout=5000)
        restarted = page.evaluate(RUN_SNAPSHOT_JS)
        report.check("restart returns shared time to zero", isinstance(restarted, dict) and restarted.get("playing") is False and restarted.get("time", 1) <= 0.01)

        # Actual JSON export is parsed and matched to the live read-only diagnostic.
        with page.expect_download(timeout=15000) as download_info:
            page.locator("#export-menu-button").click()
            page.locator("#export-json").click()
        json_download = download_info.value
        json_path = out_dir / f"{engine_name}_run.json"
        json_download.save_as(str(json_path))
        try:
            payload = json.loads(json_path.read_text(encoding="utf-8"))
            report.check("JSON export parses", True)
            compare_export(report, baseline, payload)
        except (OSError, UnicodeError, json.JSONDecodeError) as exc:
            report.check("JSON export parses", False, str(exc))

        # Also parse the actual table export and compare row count to generated data.
        with page.expect_download(timeout=15000) as csv_info:
            page.locator("#export-menu-button").click()
            page.locator("#export-csv").click()
        csv_download = csv_info.value
        csv_path = out_dir / f"{engine_name}_samples.csv"
        csv_download.save_as(str(csv_path))
        try:
            with csv_path.open("r", newline="", encoding="utf-8-sig") as stream:
                csv_records = list(csv.DictReader(stream))
            csv_rows = [row for row in csv_records if row.get('recordType', 'sample') == 'sample']
            csv_events = [row for row in csv_records if row.get('recordType') == 'event']
            headers = set(csv_rows[0]) if csv_rows else set()
            report.check("CSV export parses actual sample rows", bool(csv_rows) and {"t", "x", "v"}.issubset(headers),
                         safe_text({"rows": len(csv_rows), "headers": sorted(headers)}))
            report.check("CSV export row count matches diagnostics", len(csv_rows) == baseline.get("sampleCount"),
                         f"diagnostic={baseline.get('sampleCount')}, export={len(csv_rows)}")
            report.check("CSV event records match diagnostic event count", len(csv_events) == len(baseline.get('events', [])),
                         f"diagnostic={len(baseline.get('events', []))}, export={len(csv_events)}")
        except (OSError, UnicodeError, csv.Error) as exc:
            report.check("CSV export parses actual sample rows", False, str(exc))

        # OS-level reduced motion is changed live; then exercise the UI preference.
        page.emulate_media(reduced_motion="reduce")
        media_matches = page.evaluate("matchMedia('(prefers-reduced-motion: reduce)').matches")
        report.check("OS reduced-motion preference is dynamically applied", media_matches is True)
        reduce_checkbox = page.locator("#reduce-motion")
        if not reduce_checkbox.is_checked():
            reduce_checkbox.check()
        report.check("application reduced-motion control is enabled", reduce_checkbox.is_checked())
        paused_state = page.evaluate(RUN_SNAPSHOT_JS)
        report.check("reduced-motion test leaves replay paused", isinstance(paused_state, dict) and paused_state.get("playing") is False)
        page.emulate_media(reduced_motion='no-preference')
        reduce_checkbox.uncheck()
        page.evaluate("""() => new Promise(resolve => {
          document.querySelector('#intervention-toggle').click();
          requestAnimationFrame(() => { document.querySelector('#reduce-motion').click(); resolve(); });
        })""")
        leaf_state = page.locator('#intervention-leaf').evaluate("el => ({height:el.style.height, opacity:el.style.opacity, hidden:el.hidden})")
        report.check('reduced motion completes an interrupted disclosure instead of freezing it closed', leaf_state == {'height':'auto','opacity':'1','hidden':False}, safe_text(leaf_state))
        page.locator('#intervention-toggle').click()

        # A valid draft must become stale, then compute through the real worker.
        page.locator("#intervention-toggle").click()
        gear_number = page.get_by_role("spinbutton", name="Gear ratio numeric value")
        original_gear_value = float(gear_number.input_value())
        draft_gear_value = original_gear_value + 1
        gear_number.fill(f"{draft_gear_value:g}")
        page.wait_for_function("() => window.__fallline?.getState?.()?.dirty === true", timeout=5000)
        draft_state = compact_json_value(page.evaluate(RUN_SNAPSHOT_JS))
        report.check("valid gear draft becomes visibly stale", draft_state.get("dirty") is True and page.locator("#stale-banner").is_visible())
        pre_draft_baseline = draft_state.get("baseline", {})
        run_trial = page.locator("#run-trial")
        report.check("valid stale draft enables real trial run", run_trial.is_enabled())
        if run_trial.is_enabled():
            run_trial.click()
            page.wait_for_function(
                """() => { const s=window.__fallline?.getState?.(); if (!s?.trial) return false;
                  const walk = root => { if (!root || typeof root !== 'object') return false;
                    if (Array.isArray(root.samples) && root.config) return true;
                    return (Array.isArray(root) ? root : Object.values(root)).some(walk); };
                  return walk(s.trial) && s.dirty === false;
                }""", timeout=60000,
            )
        draft_result = compact_json_value(page.evaluate(RUN_SNAPSHOT_JS))
        draft_trial = (draft_result.get("trial") or {}).get("run") if isinstance(draft_result.get("trial"), dict) else None
        draft_config = draft_trial.get("config", {}) if isinstance(draft_trial, dict) else {}
        baseline_config = pre_draft_baseline.get("config", {})
        draft_changed = sorted(key for key in (set(baseline_config) | set(draft_config)) if baseline_config.get(key) != draft_config.get(key))
        report.check("gear draft reruns with real generated samples", isinstance(draft_trial, dict) and draft_trial.get("sampleCount", 0) > 0)
        report.check("draft rerun changes only gear ratio and preserves impulse", draft_changed == ["gearRatio"] and draft_config.get("impulse") == baseline_config.get("impulse"), safe_text(draft_changed))
        report.check("successful draft rerun clears stale state", draft_result.get("dirty") is False)

        # Invalid input must not replace the last real trial with apparent success.
        previous_trial_id = draft_trial.get("id") if isinstance(draft_trial, dict) else None
        gear_number.fill("999")
        validity = gear_number.evaluate("el => ({valid:el.validity.valid, overflow:el.validity.rangeOverflow})")
        report.check("out-of-range numeric draft is invalid", validity.get("valid") is False and validity.get("overflow") is True, safe_text(validity))
        invalid_state = compact_json_value(page.evaluate(RUN_SNAPSHOT_JS))
        report.check("invalid draft remains visibly stale", invalid_state.get("dirty") is True and page.locator("#stale-banner").is_visible())
        if run_trial.is_enabled():
            run_trial.click()
            page.wait_for_timeout(1200)
        invalid_after = compact_json_value(page.evaluate(RUN_SNAPSHOT_JS))
        current_trial = invalid_after.get("trial")
        current_trial_id = (current_trial or {}).get("run", {}).get("id") if isinstance(current_trial, dict) else None
        no_invalid_success = current_trial_id == previous_trial_id and invalid_after.get("dirty") is True
        report.check("invalid input cannot produce a successful-looking trial", no_invalid_success,
                     safe_text({"beforeTrial": previous_trial_id, "afterTrial": current_trial_id, "dirty": invalid_after.get("dirty")}))
        # Reload clears the intentionally invalid, unsaved draft without changing app state.
        page.reload(wait_until="domcontentloaded", timeout=30000)
        state = wait_for_run(page)
        baseline = state["baseline"]
        report.check("reload restores a clean, real challenge baseline", isinstance(baseline, dict) and state.get("dirty") is False)

        # Real worker repairs: only the selected design field may change; impulse remains fixed.
        page.locator("#repair-gear").click()
        page.wait_for_function(
            """() => { const s=window.__fallline?.getState?.(); if (!s?.trial) return false;
              const walk = root => { if (!root || typeof root !== 'object') return false;
                if (Array.isArray(root.samples) && root.config) return true;
                return (Array.isArray(root) ? root : Object.values(root)).some(walk); };
              return Object.prototype.hasOwnProperty.call(s.trial, 'found') || walk(s.trial);
            }""", timeout=120000,
        )
        gear_result = compact_json_value(page.evaluate(RUN_SNAPSHOT_JS))
        assert_repair(report, state, gear_result, "gearRatio", "gear repair")
        gear_trial = (gear_result.get('trial') or {}).get('run') or {}
        trial_certificate_text = page.locator('#provenance-certificate').inner_text()
        report.check('comparison provenance reports trial B certificate rather than overwriting it with baseline A', gear_trial.get('certificate') is True and trial_certificate_text.startswith('Yes'), trial_certificate_text)
        page.set_viewport_size({'width': 768, 'height': 1024})
        page.wait_for_timeout(120)
        report.check('tablet comparison exposes its A/B view selector', page.locator('#comparison-views').is_visible())
        page.set_viewport_size({'width': 1440, 'height': 900})
        page.wait_for_timeout(120)
        desktop_selector_visible = page.locator('#comparison-views').is_visible()
        report.check('desktop comparison exposes its active export selector', desktop_selector_visible)
        if desktop_selector_visible:
            page.locator('input[name="active-view"][value="b"]').check()
            with page.expect_download(timeout=10000) as trial_download_info:
                page.locator('#export-menu-button').click()
                page.locator('#export-json').click()
            trial_json_path = out_dir / f'{engine_name}_trial.json'
            trial_download_info.value.save_as(str(trial_json_path))
            trial_payload = json.loads(trial_json_path.read_text(encoding='utf-8-sig'))
            report.check('desktop trial export has the exact displayed B run ID', trial_payload.get('id') == gear_trial.get('id'), f'expected={gear_trial.get("id")}, exported={trial_payload.get("id")}')
        shared_end = float(page.locator('#time').get_attribute('max') or 0)
        baseline_end = float((gear_result.get('baseline') or {}).get('terminalTime') or 0)
        resume_time = (baseline_end + shared_end) / 2
        page.locator('#time-input').fill(f'{resume_time:.3f}')
        page.locator('#time-input').press('Enter')
        page.locator('#play').click()
        page.wait_for_timeout(180)
        resumed_time = page.evaluate('window.__fallline.getState().time')
        report.check('comparison resumes beyond baseline end instead of restarting before trial end', resumed_time >= resume_time - 0.01, f'requested={resume_time}, resumed={resumed_time}, sharedEnd={shared_end}')
        if page.evaluate('window.__fallline.getState().playing'):
            page.locator('#play').click()
        page.locator('#time-input').fill(f'{shared_end - 0.02:.3f}')
        page.locator('#time-input').press('Enter')
        page.locator('#play').click()
        page.wait_for_function('() => !window.__fallline.getState().playing', timeout=15000)
        end_text = page.locator('#scene-status').inner_text()
        report.check('comparison ended label uses the later shared end', f'{shared_end:g} s' in end_text, end_text)
        # Start the latency search from an unmodified challenge, not the repaired trial.
        page.reload(wait_until="domcontentloaded", timeout=30000)
        latency_before = wait_for_run(page)
        page.locator("#repair-latency").click()
        page.wait_for_function(
            """() => { const s=window.__fallline?.getState?.(); if (!s?.trial) return false;
              const walk = root => { if (!root || typeof root !== 'object') return false;
                if (Array.isArray(root.samples) && root.config) return true;
                return (Array.isArray(root) ? root : Object.values(root)).some(walk); };
              return Object.prototype.hasOwnProperty.call(s.trial, 'found') || walk(s.trial);
            }""", timeout=120000,
        )
        latency_result = compact_json_value(page.evaluate(RUN_SNAPSHOT_JS))
        assert_repair(report, latency_before, latency_result, "latency", "latency repair")

        # Explicit URL-selected 2D route, then fault-inject unavailable WebGL.
        fallback_page = context.new_page()
        attach_page_logging(fallback_page, report)
        fallback_page.add_init_script(RAF_COUNTER_JS)
        fallback_page.goto(local_url_with_renderer(url, "2d"), wait_until="domcontentloaded", timeout=30000)
        wait_for_run(fallback_page)
        check_canvas_2d(fallback_page, report, "?renderer=2d")
        fallback_screenshot = out_dir / f"{engine_name}_renderer-2d.png"
        fallback_page.screenshot(path=str(fallback_screenshot), full_page=False, animations="disabled")
        report.screenshots.append(str(fallback_screenshot))

        injected_page = context.new_page()
        attach_page_logging(injected_page, report)
        injected_page.add_init_script(DISABLE_WEBGL_JS)
        injected_page.add_init_script(RAF_COUNTER_JS)
        injected_page.goto(url, wait_until="domcontentloaded", timeout=30000)
        wait_for_run(injected_page)
        check_canvas_2d(injected_page, report, "injected WebGL-unavailable")
        injected_screenshot = out_dir / f"{engine_name}_webgl-unavailable.png"
        injected_page.screenshot(path=str(injected_screenshot), full_page=False, animations="disabled")
        report.screenshots.append(str(injected_screenshot))

        # Lose a real rendering context after successful startup, not only at startup.
        lost_page = context.new_page()
        attach_page_logging(lost_page, report)
        lost_page.goto(url, wait_until='domcontentloaded', timeout=30000)
        loss_before = wait_for_run(lost_page)
        loss_mode = loss_before.get('renderMode')
        if loss_mode == 'webgl':
            loss_kind = lost_page.locator('#robot-canvas').evaluate("""canvas => {
              const gl = canvas.getContext('webgl2');
              const extension = gl?.getExtension('WEBGL_lose_context');
              if (extension) { extension.loseContext(); return 'driver context loss'; }
              canvas.dispatchEvent(new Event('webglcontextlost', {cancelable:true}));
              return 'context-loss event injection';
            }""")
            lost_page.wait_for_timeout(400)
            check_canvas_2d(lost_page, report, loss_kind)
            loss_after = lost_page.evaluate(RUN_SNAPSHOT_JS)
            report.check('context loss preserves the actual run identity',
                         loss_before['baseline']['id'] == loss_after['baseline']['id'])
        else:
            check_canvas_2d(lost_page, report, 'natural no-WebGL startup')

        # Runtime external requests are recorded and must not escape the local-only boundary.
        external = [entry for entry in report.network if entry["action"].startswith("blocked-external")]
        report.check("no external runtime network requests attempted", not external, safe_text(external))
        console_errors = [entry for entry in report.console if entry.get("type") in ("error", "pageerror")]
        report.check("browser console and uncaught errors are clean", not console_errors, safe_text(console_errors))
    except Exception as exc:
        report.errors.append(f"{type(exc).__name__}: {exc}")
        report.errors.append(traceback.format_exc())
    finally:
        if context is not None:
            try:
                context.close()
            except Exception as exc:
                report.errors.append(f"context close: {exc}")
        if browser is not None:
            try:
                browser.close()
            except Exception as exc:
                report.errors.append(f"browser close: {exc}")
    return report.finish()


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="FALLLINE real-app Playwright acceptance checks")
    parser.add_argument("--url", default="http://127.0.0.1:4168", help="local FALLLINE application URL")
    parser.add_argument("--engines", default="chromium,firefox,webkit", help="comma-separated Playwright engines")
    parser.add_argument("--out", default="reports/browser", help="output directory for report, downloads, and screenshots")
    args = parser.parse_args(argv)
    engines = [value.strip().lower() for value in args.engines.split(",") if value.strip()]
    valid = {"chromium", "firefox", "webkit"}
    if not engines or any(value not in valid for value in engines):
        parser.error("--engines must be a comma-separated selection of chromium,firefox,webkit")
    args.engines = engines
    return args


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    output = Path(args.out).expanduser().resolve()
    output.mkdir(parents=True, exist_ok=True)
    started = time.time()
    results: list[dict[str, Any]] = []
    with sync_playwright() as playwright:
        for engine_name in args.engines:
            print(f"[{engine_name}] running FALLLINE acceptance checks", flush=True)
            results.append(run_engine(playwright, engine_name, args.url, output))
            print(f"[{engine_name}] {results[-1]['status']}: {len(results[-1]['assertions'])} assertions, "
                  f"{len(results[-1]['failures'])} failures, {len(results[-1]['errors'])} errors", flush=True)
    overall = "pass" if results and all(result["status"] == "pass" for result in results) else "fail"
    payload = {
        "application_url": args.url, "engines_requested": args.engines,
        "status": overall, "duration_seconds": round(time.time() - started, 3),
        "viewport_matrix": [{"width": w, "height": h} for w, h in VIEWPORTS],
        "engines": results,
    }
    report_path = output / "report.json"
    report_path.write_text(json.dumps(payload, indent=2, ensure_ascii=False, allow_nan=False) + "\n", encoding="utf-8")
    print(f"Report: {report_path}")
    return 0 if overall == "pass" else 1


if __name__ == "__main__":
    raise SystemExit(main())
