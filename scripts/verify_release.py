"""Verify an extracted FALLLINE release without installing application dependencies.

The verifier treats the archive as untrusted input, validates its manifest before
extraction, serves only the extracted ``dist`` directory through the included
Node static server, and checks the live browser result and JSON export.
"""
from __future__ import annotations

import argparse
from dataclasses import dataclass
import hashlib
import hmac
import json
import os
from pathlib import Path
import re
import shutil
import socket
import stat
import subprocess
import time
import uuid
import urllib.error
import urllib.request
import zipfile
from typing import Any, Iterable
from urllib.parse import urlsplit


ARCHIVE_ROOT = "Fallline"
MANIFEST_NAME = "MANIFEST.sha256"
MANAGED_SCRATCH = Path("F:/hermes/cache/scratch")
DEFAULT_ENGINES = ("chromium", "firefox", "webkit")
FORBIDDEN_PORT = 4168
PREFERRED_PORT = 4179


class ArchiveVerificationError(ValueError):
    """Raised when an archive cannot be trusted as a FALLLINE release."""


@dataclass(frozen=True)
class ArchiveInfo:
    """Validated archive metadata used by the extraction and report stages."""

    archive: Path
    files: tuple[str, ...]
    manifest: dict[str, str]


def canonical_json(value: Any) -> str:
    """Serialize JSON values deterministically for cross-browser comparisons."""
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":"), allow_nan=False)


def _private_name(part: str) -> bool:
    lower = part.casefold()
    if lower in {
        "node_modules", "__pycache__", ".pytest_cache", ".venv", "venv",
        "browser-temp", "rerun", "credentials", "credential", "secrets",
        "secret", "passwords", "password", "tokens", "token", "private",
        "resume", "id_rsa",
    }:
        return True
    if lower.startswith(("local-", "id_rsa.")):
        return True
    if lower.startswith(".env"):
        return True
    if any(word in lower for word in ("credential", "password", "secret", "private", "resume")):
        return True
    return lower.endswith((".pem", ".key", ".p12", ".pfx", ".log", ".db", ".sqlite", ".dmp", ".pyc", ".zip"))


def _validate_relative_path(relative: str) -> str:
    """Validate a manifest path and return its POSIX spelling."""
    if not relative or "\x00" in relative:
        raise ArchiveVerificationError("manifest contains an empty or NUL path")
    normalized = relative.replace("\\", "/")
    if normalized.startswith("/") or re.match(r"^[A-Za-z]:/", normalized):
        raise ArchiveVerificationError(f"manifest path is absolute: {relative!r}")
    parts = normalized.split("/")
    if any(not part or part in {".", ".."} for part in parts):
        raise ArchiveVerificationError(f"manifest path contains traversal: {relative!r}")
    if any(":" in part for part in parts):
        raise ArchiveVerificationError(f"manifest path contains a Windows drive or stream colon: {relative!r}")
    if any(part.startswith(".") and tuple(parts) != (".gitignore",) for part in parts):
        raise ArchiveVerificationError(f"private dot path is not allowed: {relative!r}")
    if any(_private_name(part) for part in parts):
        raise ArchiveVerificationError(f"private path is not allowed: {relative!r}")
    return "/".join(parts)


def _archive_path(name: str) -> tuple[str, bool]:
    """Validate a ZIP member and return (relative path, is_directory)."""
    if not isinstance(name, str) or not name or "\x00" in name:
        raise ArchiveVerificationError("archive contains an empty or NUL member name")
    normalized = name.replace("\\", "/")
    if normalized.startswith("/") or re.match(r"^[A-Za-z]:/", normalized):
        raise ArchiveVerificationError(f"archive member is absolute: {name!r}")
    is_directory = normalized.endswith("/")
    trimmed = normalized[:-1] if is_directory else normalized
    parts = trimmed.split("/")
    if any(not part or part in {".", ".."} for part in parts):
        raise ArchiveVerificationError(f"archive member contains traversal: {name!r}")
    if any(":" in part for part in parts):
        raise ArchiveVerificationError(f"archive member contains a Windows drive or stream colon: {name!r}")
    if not parts or parts[0] != ARCHIVE_ROOT:
        raise ArchiveVerificationError(f"archive member must be under {ARCHIVE_ROOT}/: {name!r}")
    relative_parts = parts[1:]
    if not relative_parts:
        if not is_directory:
            raise ArchiveVerificationError(f"archive root is not a regular file: {name!r}")
        return "", True
    relative = "/".join(relative_parts)
    if any(part.startswith(".") and tuple(relative_parts) != (".gitignore",) for part in relative_parts):
        raise ArchiveVerificationError(f"private dot path is not allowed: {name!r}")
    if any(_private_name(part) for part in relative_parts):
        raise ArchiveVerificationError(f"private path is not allowed: {name!r}")
    return relative, is_directory


def _member_kind(info: zipfile.ZipInfo) -> None:
    mode = (info.external_attr >> 16) & 0xFFFF
    kind = stat.S_IFMT(mode)
    if kind == stat.S_IFLNK:
        raise ArchiveVerificationError(f"symlink archive member is not allowed: {info.filename!r}")
    if kind not in (0, stat.S_IFREG, stat.S_IFDIR):
        raise ArchiveVerificationError(f"special archive member is not allowed: {info.filename!r}")
    if info.flag_bits & 0x1:
        raise ArchiveVerificationError(f"encrypted archive member is not allowed: {info.filename!r}")


def parse_manifest(data: bytes, files: Iterable[str]) -> dict[str, str]:
    """Parse strict ``sha256  relative/path`` rows and require every file."""
    try:
        text = data.decode("utf-8")
    except UnicodeDecodeError as exc:
        raise ArchiveVerificationError("manifest is not valid UTF-8") from exc
    expected_files = {_validate_relative_path(path) for path in files}
    manifest: dict[str, str] = {}
    for line_number, line in enumerate(text.splitlines(), start=1):
        if not line.strip():
            raise ArchiveVerificationError(f"manifest line {line_number} is empty")
        match = re.fullmatch(r"([0-9a-fA-F]{64})  ([^\r\n]+)", line)
        if not match:
            raise ArchiveVerificationError(f"invalid manifest line {line_number}")
        digest, raw_path = match.groups()
        relative = _validate_relative_path(raw_path)
        if relative in manifest:
            raise ArchiveVerificationError(f"manifest contains a duplicate path: {relative}")
        if relative not in expected_files:
            raise ArchiveVerificationError(f"manifest path is not present in archive: {relative}")
        manifest[relative] = digest.lower()
    missing = sorted(expected_files - set(manifest))
    if missing:
        raise ArchiveVerificationError(f"archive file is not listed in manifest: {missing[0]}")
    return manifest


def inspect_archive(archive_path: Path | str) -> ArchiveInfo:
    """Validate ZIP structure, manifest membership, and every file digest."""
    archive_path = Path(archive_path).expanduser().resolve()
    if not archive_path.is_file():
        raise ArchiveVerificationError(f"archive does not exist: {archive_path}")
    try:
        archive = zipfile.ZipFile(archive_path)
    except (OSError, zipfile.BadZipFile) as exc:
        raise ArchiveVerificationError(f"cannot read ZIP archive: {archive_path}") from exc
    try:
        seen: set[str] = set()
        regular: dict[str, zipfile.ZipInfo] = {}
        manifest_info: zipfile.ZipInfo | None = None
        for info in archive.infolist():
            relative, is_directory = _archive_path(info.filename)
            _member_kind(info)
            key = relative.rstrip("/").casefold()
            if key in seen:
                raise ArchiveVerificationError(f"archive contains a duplicate member: {info.filename!r}")
            seen.add(key)
            if is_directory:
                continue
            if relative == MANIFEST_NAME:
                manifest_info = info
            else:
                regular[relative] = info
        if manifest_info is None:
            raise ArchiveVerificationError(f"archive is missing {MANIFEST_NAME}")
        manifest = parse_manifest(archive.read(manifest_info), regular)
        for relative, info in sorted(regular.items()):
            actual = hashlib.sha256(archive.read(info)).hexdigest()
            if not hmac.compare_digest(actual, manifest[relative]):
                raise ArchiveVerificationError(f"manifest hash mismatch: {relative}")
        return ArchiveInfo(archive=archive_path, files=tuple(sorted(regular)), manifest=manifest)
    except (KeyError, RuntimeError, OSError, zipfile.BadZipFile) as exc:
        raise ArchiveVerificationError(f"cannot read archive member: {exc}") from exc
    finally:
        archive.close()


def ensure_managed_work_dir(work_dir: Path | str | None) -> Path:
    """Return a directory under the managed scratch root, never system temp."""
    managed = MANAGED_SCRATCH.expanduser().resolve()
    candidate = (Path(work_dir).expanduser() if work_dir is not None else managed).resolve()
    try:
        candidate.relative_to(managed)
    except ValueError as exc:
        raise ArchiveVerificationError(
            f"work directory must be inside managed scratch {managed}"
        ) from exc
    candidate.mkdir(parents=True, exist_ok=True)
    if not candidate.is_dir():
        raise ArchiveVerificationError(f"work directory is not a directory: {candidate}")
    return candidate


def _new_isolated_directory(base: Path) -> Path:
    for _ in range(20):
        candidate = base / f"fallline-verify-{uuid.uuid4().hex}"
        try:
            candidate.mkdir()
            return candidate
        except FileExistsError:
            continue
    raise ArchiveVerificationError("could not allocate an isolated verification directory")


def extract_archive(archive_path: Path | str, destination: Path | str, info: ArchiveInfo | None = None) -> Path:
    """Extract a previously validated archive into an empty isolated directory."""
    destination = Path(destination).resolve()
    if destination.exists():
        if not destination.is_dir() or any(destination.iterdir()):
            raise ArchiveVerificationError("extraction directory must be an empty directory")
    else:
        destination.mkdir(parents=True, exist_ok=False)
    info = info or inspect_archive(archive_path)
    try:
        with zipfile.ZipFile(info.archive) as archive:
            for member in archive.infolist():
                relative, is_directory = _archive_path(member.filename)
                _member_kind(member)
                target = destination / ARCHIVE_ROOT / relative
                if is_directory:
                    target.mkdir(parents=True, exist_ok=True)
                    continue
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_bytes(archive.read(member))
        root = destination / ARCHIVE_ROOT
        if not (root / "scripts" / "serve.mjs").is_file():
            raise ArchiveVerificationError("validated archive does not contain scripts/serve.mjs")
        if not (root / "dist" / "index.html").is_file():
            raise ArchiveVerificationError("validated archive does not contain dist/index.html")
        return root
    except (OSError, RuntimeError, zipfile.BadZipFile) as exc:
        raise ArchiveVerificationError(f"could not extract validated archive: {exc}") from exc


def _port_available(port: int) -> bool:
    if port == FORBIDDEN_PORT:
        return False
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as probe:
        probe.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        try:
            probe.bind(("127.0.0.1", port))
        except OSError:
            return False
    return True


def choose_loopback_port() -> int:
    """Prefer the documented child port, otherwise ask the OS for a free one."""
    if _port_available(PREFERRED_PORT):
        return PREFERRED_PORT
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as probe:
        probe.bind(("127.0.0.1", 0))
        port = int(probe.getsockname()[1])
    if port == FORBIDDEN_PORT:
        return choose_loopback_port()
    return port


def _server_output(process: subprocess.Popen[str]) -> str:
    pieces: list[str] = []
    for stream in (process.stdout, process.stderr):
        if stream is not None:
            try:
                pieces.append(stream.read())
            except OSError:
                pass
    return "".join(pieces).strip()


def start_static_server(root: Path, port: int, timeout: float = 15.0) -> subprocess.Popen[str]:
    """Start only the extracted server child and wait for its local HTTP response."""
    if port == FORBIDDEN_PORT:
        raise ArchiveVerificationError("the verifier may not use the parent server port 4168")
    env = os.environ.copy()
    env["PORT"] = str(port)
    try:
        process = subprocess.Popen(
            ["node", "scripts/serve.mjs"],
            cwd=str(root),
            env=env,
            stdin=subprocess.DEVNULL,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
        )
    except OSError as exc:
        raise ArchiveVerificationError(f"could not start dependency-free Node server: {exc}") from exc
    url = f"http://127.0.0.1:{port}/"
    deadline = time.monotonic() + timeout
    try:
        while time.monotonic() < deadline:
            if process.poll() is not None:
                raise ArchiveVerificationError(
                    f"static server exited during startup: {_server_output(process)}"
                )
            try:
                with urllib.request.urlopen(url, timeout=0.5) as response:
                    if response.status == 200:
                        return process
            except (urllib.error.URLError, TimeoutError, OSError):
                pass
            time.sleep(0.05)
        raise ArchiveVerificationError(f"static server did not become ready at {url}")
    except Exception:
        stop_owned_process(process)
        raise


def stop_owned_process(process: subprocess.Popen[str] | None) -> None:
    """Stop only the subprocess object created by this verifier."""
    if process is None or process.poll() is not None:
        return
    process.terminate()
    try:
        process.wait(timeout=5)
    except subprocess.TimeoutExpired:
        process.kill()
        process.wait(timeout=5)


def _assertion(report: dict[str, Any], name: str, passed: bool, detail: str = "") -> None:
    item = {"name": name, "status": "pass" if passed else "fail"}
    if detail:
        item["detail"] = detail
    report.setdefault("assertions", []).append(item)
    if not passed:
        report.setdefault("failures", []).append(name + (f": {detail}" if detail else ""))


def _local_request_allowed(request_url: str, port: int) -> bool:
    parsed = urlsplit(request_url)
    if parsed.scheme in {"blob", "data"}:
        return True
    return (
        parsed.scheme in {"http", "https"}
        and (parsed.hostname or "").casefold() in {"127.0.0.1", "localhost", "::1"}
        and parsed.port == port
    )


def _run_browser_engine(playwright: Any, engine_name: str, url: str, port: int, output_dir: Path) -> dict[str, Any]:
    report: dict[str, Any] = {"engine": engine_name, "status": "error", "assertions": [], "failures": [], "errors": [], "external_requests": [], "console_errors": []}
    browser = None
    context = None
    baseline: dict[str, Any] | None = None
    try:
        engine = getattr(playwright, engine_name)
        launch_args: dict[str, Any] = {"headless": True}
        if engine_name == "chromium":
            launch_args["args"] = ["--use-angle=swiftshader"]
        browser = engine.launch(**launch_args)
        context = browser.new_context(accept_downloads=True, service_workers="block")

        def route_handler(route: Any) -> None:
            request_url = route.request.url
            if _local_request_allowed(request_url, port):
                route.continue_()
            else:
                report["external_requests"].append(request_url)
                route.abort("blockedbyclient")

        context.route("**/*", route_handler)
        if hasattr(context, "route_web_socket"):
            def websocket_handler(route: Any) -> None:
                if _local_request_allowed(route.url, port):
                    route.connect_to_server()
                else:
                    report["external_requests"].append(route.url)
                    route.close(code=1008, reason="external network blocked")
            context.route_web_socket("**/*", websocket_handler)

        page = context.new_page()
        page.on("pageerror", lambda error: report["errors"].append(str(error)))
        page.on("console", lambda message: report["console_errors"].append(message.text) if message.type == "error" else None)
        response = page.goto(url, wait_until="domcontentloaded", timeout=30_000)
        _assertion(report, "local extracted application responds", response is not None and response.status == 200, f"status={response.status if response else 'no response'}")
        page.wait_for_function(
            """() => {
                const run = window.__fallline?.getState?.()?.baseline;
                return typeof run?.id === 'string' && run.id.length > 0
                    && run.config && typeof run.config === 'object'
                    && Array.isArray(run.samples) && run.samples.length > 0
                    && run.samples.every(sample => sample && Number.isFinite(sample.t));
            }""",
            timeout=60_000,
        )
        baseline_json = page.evaluate("() => JSON.stringify(window.__fallline.getState().baseline)")
        baseline = json.loads(baseline_json)
        _assertion(
            report,
            "worker.ready baseline has sample id",
            isinstance(baseline.get("id"), str) and bool(baseline["id"]) and isinstance(baseline.get("samples"), list) and bool(baseline["samples"]),
        )
        _assertion(report, "baseline configuration is present", isinstance(baseline.get("config"), dict) and bool(baseline["config"]))

        export_path = output_dir / f"{engine_name}-baseline.json"
        with page.expect_download(timeout=15_000) as download_info:
            page.locator("#export-menu-button").click()
            page.locator("#export-json").click()
        download_info.value.save_as(str(export_path))
        exported = json.loads(export_path.read_text(encoding="utf-8"))
        _assertion(report, "JSON export parses", True)
        _assertion(report, "JSON export equals live baseline", canonical_json(exported) == canonical_json(baseline))
        _assertion(report, "JSON export id matches baseline", exported.get("id") == baseline.get("id"))
        _assertion(report, "JSON export config matches baseline", canonical_json(exported.get("config")) == canonical_json(baseline.get("config")))
        _assertion(report, "JSON export samples match baseline", canonical_json(exported.get("samples")) == canonical_json(baseline.get("samples")))
        report["baseline"] = {"id": baseline.get("id"), "sample_count": len(baseline.get("samples", []))}
        report["status"] = "pass" if not report["failures"] and not report["errors"] and not report["console_errors"] and not report["external_requests"] else "fail"
    except Exception as exc:
        report["errors"].append(f"{type(exc).__name__}: {exc}")
        report["status"] = "error"
    finally:
        if context is not None:
            context.close()
        if browser is not None:
            browser.close()
    return report


def verify_release(archive_path: Path | str, output_dir: Path | str, work_dir: Path | str | None = None, engines: Iterable[str] = DEFAULT_ENGINES) -> dict[str, Any]:
    """Run archive, startup, browser, and export checks and return a JSON report."""
    archive_path = Path(archive_path).expanduser().resolve()
    output_dir = Path(output_dir).expanduser().resolve()
    report: dict[str, Any] = {
        "verifier": "fallline-extracted-release",
        "status": "fail",
        "archive": str(archive_path),
        "archive_sha256": None,
        "archive_files": None,
        "server_port": None,
        "engines": [],
        "errors": [],
    }
    process: subprocess.Popen[str] | None = None
    isolated: Path | None = None
    try:
        info = inspect_archive(archive_path)
        report["archive_sha256"] = hashlib.sha256(archive_path.read_bytes()).hexdigest()
        report["archive_files"] = len(info.files)
        base = ensure_managed_work_dir(work_dir)
        isolated = _new_isolated_directory(base)
        root = extract_archive(archive_path, isolated, info)
        port = choose_loopback_port()
        if port == FORBIDDEN_PORT:
            raise ArchiveVerificationError("the verifier selected the parent server port 4168")
        report["server_port"] = port
        process = start_static_server(root, port)
        url = f"http://127.0.0.1:{port}/"
        selected = tuple(dict.fromkeys(engine.strip().lower() for engine in engines if engine.strip()))
        invalid = [engine for engine in selected if engine not in DEFAULT_ENGINES]
        if not selected or invalid:
            raise ArchiveVerificationError(f"unsupported browser engine selection: {invalid or 'none'}")
        browser_output = isolated / "browser-output"
        browser_output.mkdir()
        from playwright.sync_api import sync_playwright
        with sync_playwright() as playwright:
            results: list[dict[str, Any]] = []
            for engine_name in selected:
                results.append(_run_browser_engine(playwright, engine_name, url, port, browser_output))
        report["engines"] = results
        report["status"] = "pass" if (
            not report["errors"]
            and len(results) == len(selected)
            and all(item["status"] == "pass" for item in results)
            and all(not item["external_requests"] for item in results)
        ) else "fail"
    except Exception as exc:
        report["errors"].append(f"{type(exc).__name__}: {exc}")
        report["status"] = "fail"
    finally:
        stop_owned_process(process)
        if isolated is not None:
            shutil.rmtree(isolated, ignore_errors=True)
    output_dir.mkdir(parents=True, exist_ok=True)
    return report


def _argument_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--archive", required=True, type=Path, help="validated source ZIP to verify")
    parser.add_argument("--out", required=True, type=Path, help="JSON report path")
    parser.add_argument("--work-dir", type=Path, help=f"managed scratch directory under {MANAGED_SCRATCH}")
    parser.add_argument("--engines", default=",".join(DEFAULT_ENGINES), help="comma-separated Playwright engines")
    return parser


def main(argv: list[str] | None = None) -> int:
    args = _argument_parser().parse_args(argv)
    report = verify_release(args.archive, args.out.parent, args.work_dir, args.engines.split(","))
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(json.dumps({"status": report["status"], "out": str(args.out.resolve())}, ensure_ascii=False))
    return 0 if report["status"] == "pass" else 1


if __name__ == "__main__":
    raise SystemExit(main())
