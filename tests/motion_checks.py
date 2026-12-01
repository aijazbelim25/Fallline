"""Bounded live-app QA for presentation motion and responsive state integrity.

This script never seeds a run or replaces the worker. It waits for the real
baseline result, then exercises presentation-only controls, replay transport,
reduced motion, visibility, and the requested viewport sizes.

Run from the repository root while the parent server is already running::

    py -3.12 tests/motion_checks.py --url http://127.0.0.1:4168 \
        --engines chromium,firefox,webkit --out reports/motion

The report distinguishes hard failures from an optional chart-API integration
probe that remains pending until the parent integrates the chart owner output.
"""
from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path
from typing import Any

try:
    from playwright.sync_api import sync_playwright
except ImportError as exc:  # Give a useful CLI failure instead of a traceback.
    print(f"Playwright for this Python interpreter is required: {exc}", file=sys.stderr)
    raise SystemExit(2) from exc


parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--url", default="http://127.0.0.1:4168")
parser.add_argument("--engines", default="chromium,firefox,webkit")
parser.add_argument("--out", default="reports/motion")
ARGS = parser.parse_args()
ENGINES = [item.strip() for item in ARGS.engines.split(",") if item.strip()]
OUT = Path(ARGS.out)
OUT.mkdir(parents=True, exist_ok=True)

VIEWPORTS = ((320, 568), (390, 844), (768, 1024), (1440, 900))

INIT_SCRIPT = r"""
(() => {
  const qa = window.__motionQa = { rafCount: 0 };
  const nativeRequest = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = callback => nativeRequest(timestamp => {
    qa.rafCount += 1;
    callback(timestamp);
  });
})();
"""

SNAPSHOT_JS = r"""() => {
  const state = window.__fallline?.getState?.();
  const run = state?.baseline;
  if (!run) return null;
  return {
    id: run.id,
    config: run.config,
    sampleCount: Array.isArray(run.samples) ? run.samples.length : null,
    samples: run.samples,
    events: run.events,
    time: state.time,
    playing: state.playing,
    renderMode: state.renderMode,
  };
}"""

BASELINE_READY_JS = r"""() => {
  const state = window.__fallline?.getState?.();
  return Boolean(state?.baseline && Array.isArray(state.baseline.samples)
    && state.baseline.samples.length > 0);
}"""


class EngineReport:
    def __init__(self, engine: str) -> None:
        self.engine = engine
        self.assertions: list[dict[str, Any]] = []
        self.failures: list[str] = []
        self.pending: list[str] = []
        self.errors: list[str] = []
        self.screenshots: list[str] = []
        self.console_errors: list[str] = []
        self.page_errors: list[str] = []
        self.started_at = time.time()

    def check(self, name: str, passed: bool, detail: str = "") -> None:
        record = {"name": name, "status": "pass" if passed else "fail", "detail": detail}
        self.assertions.append(record)
        if not passed:
            self.failures.append(name + (f": {detail}" if detail else ""))

    def mark_pending(self, name: str, detail: str) -> None:
        self.assertions.append({"name": name, "status": "pending", "detail": detail})
        self.pending.append(name + (f": {detail}" if detail else ""))

    def finish(self) -> dict[str, Any]:
        status = "error" if self.errors else "fail" if self.failures else "partial" if self.pending else "pass"
        return {
            "engine": self.engine,
            "status": status,
            "assertions": self.assertions,
            "failures": self.failures,
            "pending": self.pending,
            "errors": self.errors,
            "consoleErrors": self.console_errors,
            "pageErrors": self.page_errors,
            "screenshots": self.screenshots,
            "durationSeconds": round(time.time() - self.started_at, 3),
        }


def json_snapshot(page: Any) -> dict[str, Any] | None:
    value = page.evaluate(SNAPSHOT_JS)
    return value if isinstance(value, dict) else None


def snapshot_key(value: dict[str, Any] | None) -> str:
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":"))


def reset_raf_counter(page: Any) -> None:
    page.evaluate("window.__motionQa && (window.__motionQa.rafCount = 0)")


def raf_count(page: Any) -> int:
    value = page.evaluate("window.__motionQa?.rafCount ?? -1")
    return int(value)


def wait_for_baseline(page: Any, timeout: int = 60000) -> None:
    page.wait_for_function(BASELINE_READY_JS, timeout=timeout)
    page.wait_for_timeout(150)


def check_page_logs(report: EngineReport, label: str) -> None:
    if report.page_errors:
        report.check(f"{label}: no page errors", False, " | ".join(report.page_errors[-3:]))
    else:
        report.check(f"{label}: no page errors", True)
    if report.console_errors:
        report.check(f"{label}: no console errors", False, " | ".join(report.console_errors[-3:]))
    else:
        report.check(f"{label}: no console errors", True)


def state_ready_for_case(page: Any, expected_case: str) -> bool:
    return bool(page.evaluate(
        """expected => {
          const s = window.__fallline?.getState?.();
          const selected = document.querySelector('#case-select')?.value;
          return selected === expected && !!s?.baseline
            && Array.isArray(s.baseline.samples) && s.baseline.samples.length > 0
            && !s.playing;
        }""",
        expected_case,
    ))


def exercise_layout(report: EngineReport, page: Any, engine: str) -> None:
    for width, height in VIEWPORTS:
        page.set_viewport_size({"width": width, "height": height})
        page.wait_for_timeout(120)
        metrics = page.evaluate(
            """() => {
              const visible = el => {
                const r = el.getBoundingClientRect();
                const style = getComputedStyle(el);
                return !el.hidden && style.display !== 'none' && style.visibility !== 'hidden'
                  && r.width > 0 && r.height > 0;
              };
              const primary = [...document.querySelectorAll('.button-primary')]
                .filter(visible).map(el => {
                  const r = el.getBoundingClientRect();
                  return {id: el.id, width: r.width, height: r.height};
                });
              return {
                innerWidth: window.innerWidth,
                documentWidth: document.documentElement.scrollWidth,
                bodyWidth: document.body.scrollWidth,
                primary,
                timelineTicks: [...document.querySelectorAll('#timeline-axis .axis-label')].map(el => {
                  const r = el.getBoundingClientRect();
                  const axis = el.parentElement.getBoundingClientRect();
                  return {text: el.textContent, height: r.height,
                    lineHeight: parseFloat(getComputedStyle(el).lineHeight),
                    withinAxis: r.left >= axis.left - 1 && r.right <= axis.right + 1};
                }),
              };
            }"""
        )
        overflow = max(metrics["documentWidth"], metrics["bodyWidth"]) <= metrics["innerWidth"] + 1
        report.check(
            f"layout {width}x{height}: no horizontal overflow",
            overflow,
            json.dumps(metrics, sort_keys=True),
        )
        undersized = [
            f"{item['id']}={item['width']:.1f}x{item['height']:.1f}"
            for item in metrics["primary"]
            if item["width"] < 44 or item["height"] < 44
        ]
        report.check(
            f"layout {width}x{height}: visible primary targets at least 44px",
            not undersized,
            ", ".join(undersized),
        )
        report.check(
            f"layout {width}x{height}: timeline ticks stay on one line inside the axis",
            bool(metrics["timelineTicks"]) and all(tick["height"] <= tick["lineHeight"] + 1
                and tick["withinAxis"] for tick in metrics["timelineTicks"]),
            json.dumps(metrics["timelineTicks"]),
        )
        screenshot = OUT / f"{engine}_{width}x{height}.png"
        page.screenshot(path=str(screenshot), full_page=True)
        report.screenshots.append(str(screenshot))


def exercise_normal_motion(report: EngineReport, page: Any) -> None:
    initial = json_snapshot(page)
    report.check("initial real run is paused", bool(initial and initial["playing"] is False))
    report.check("initial real run has samples", bool(initial and initial["sampleCount"] > 0))

    # Let the one-shot initial draw settle before testing for a persistent loop.
    page.wait_for_timeout(220)
    reset_raf_counter(page)
    page.wait_for_timeout(220)
    report.check(
        "paused replay does not keep rendering",
        raf_count(page) <= 1,
        f"requestAnimationFrame calls while paused: {raf_count(page)}",
    )

    before_motion = json_snapshot(page)
    reset_raf_counter(page)
    page.locator("#view-inspect").click()
    page.wait_for_timeout(120)
    mid_motion = json_snapshot(page)
    report.check(
        "camera presentation motion keeps run identity and samples immutable",
        snapshot_key(before_motion) == snapshot_key(mid_motion),
    )
    report.check(
        "camera control remains available during presentation motion",
        page.locator("#view-side").is_visible() and page.locator("#view-inspect").is_visible(),
    )
    camera_frames = raf_count(page)
    report.check(
        "camera motion schedules bounded presentation work",
        0 < camera_frames <= 200,
        f"raw requestAnimationFrame callbacks in probe window: {camera_frames}",
    )

    # Interrupt and reverse the camera motion several times. The final explicit
    # choice must win, and controls must not disappear during cancellation.
    for selector in ("#view-side", "#view-inspect", "#view-side", "#view-inspect", "#view-side"):
        page.locator(selector).click()
    page.wait_for_timeout(500)
    report.check(
        "rapid camera choices leave the final side view selected",
        page.locator("#view-side").get_attribute("aria-pressed") == "true"
        and page.locator("#view-inspect").get_attribute("aria-pressed") == "false",
    )
    after_camera = json_snapshot(page)
    report.check("camera choices do not alter replay state", snapshot_key(before_motion) == snapshot_key(after_camera))

    before_reduce = json_snapshot(page)
    page.locator("#view-inspect").click()
    page.locator("#reduce-motion").check()
    report.check("reduced motion completes active presentation transitions",
                 page.evaluate("window.__fallline.getState().activePresentationMotion === 0"))
    # Measure after reduction; actionability waits before checking the control
    # can legitimately contain camera frames, particularly in WebKit.
    reset_raf_counter(page)
    page.wait_for_timeout(180)
    report.check(
        "enabling reduced motion during camera animation preserves run state",
        snapshot_key(before_reduce) == snapshot_key(json_snapshot(page)),
    )
    report.check(
        "enabling reduced motion during animation cancels presentation work",
        raf_count(page) <= 3,
        f"raw requestAnimationFrame callbacks after reduction: {raf_count(page)}",
    )
    page.locator("#reduce-motion").uncheck()
    page.locator("#view-side").click()

    before_mechanism = json_snapshot(page)
    page.locator(".mechanism-row[data-mechanism='torque']").click()
    page.wait_for_timeout(420)
    page.locator(".mechanism-row[data-mechanism='balance']").click()
    page.wait_for_timeout(300)
    report.check(
        "mechanism presentation motion keeps run ID, time, and samples immutable",
        snapshot_key(before_mechanism) == snapshot_key(json_snapshot(page)),
    )
    report.check(
        "mechanism controls remain visible after interrupted motion",
        page.locator(".mechanism-row").count() == 4
        and all(page.locator(".mechanism-row").nth(i).is_visible() for i in range(4)),
    )

    # Exercise the real transport, then verify a pause stops the loop.
    page.locator("#restart").click()
    reset_raf_counter(page)
    page.locator("#play").click()
    page.wait_for_timeout(100)
    playing = json_snapshot(page)
    report.check("explicit Play starts replay", bool(playing and playing["playing"] is True))
    page.locator("#play").click()
    paused = json_snapshot(page)
    report.check("explicit Pause stops replay", bool(paused and paused["playing"] is False))
    # The Pause button has finite tactile feedback. Distinguish that from an
    # idle replay loop, then retain the strict no-continuing-frames assertion.
    page.wait_for_function("window.__fallline.getState().activePresentationMotion === 0", timeout=1500)
    # Anime.js removes completed timers on its following engine ticks.
    page.wait_for_timeout(220)
    reset_raf_counter(page)
    page.wait_for_timeout(220)
    report.check("paused replay stops its frame loop after finite button feedback", raf_count(page) <= 1, f"calls: {raf_count(page)}")


def exercise_transport_interruptions(report: EngineReport, page: Any) -> None:
    before = json_snapshot(page)
    for selector, label in (("#next-event", "event seek"), ("#step-back", "previous-sample step"), ("#step-forward", "next-sample step")):
        result = page.evaluate("""selector => {
            document.querySelector('#restart').click();
            document.querySelector('#play').click();
            const started = window.__fallline.getState().playing;
            const target = document.querySelector(selector);
            const enabled = Boolean(target && !target.disabled);
            target.click();
            const state = window.__fallline.getState();
            const play = document.querySelector('#play');
            return {started, enabled, playing: state.playing, text: play.textContent.trim(), aria: play.getAttribute('aria-label')};
        }""", selector)
        report.check(
            f'{label} pauses replay and synchronizes the transport name',
            result['started'] and result['enabled'] and not result['playing']
            and result['text'] == 'Play' and result['aria'] == 'Play playback',
            json.dumps(result),
        )
    after = json_snapshot(page)
    keys = ('id', 'config', 'samples', 'events')
    before_run = {key: before[key] for key in keys} if before else None
    after_run = {key: after[key] for key in keys} if after else None
    report.check('transport interruptions preserve the recorded run', before_run is not None and before_run == after_run)
    page.locator('#restart').click()
    page.wait_for_function('window.__fallline.getState().activePresentationMotion === 0', timeout=1500)
    page.wait_for_timeout(220)


def exercise_hidden_motion(report: EngineReport, page: Any) -> None:
    # A controlled visibility override lets every engine exercise the same
    # visibilitychange branch without pretending that a headless tab switch is
    # equivalent to a user's OS-level tab switch.
    page.locator("#restart").click()
    page.locator("#play").click()
    page.wait_for_timeout(70)
    reset_raf_counter(page)
    supported = bool(page.evaluate(
        """() => {
          try {
            Object.defineProperty(document, 'hidden', {configurable: true, value: true});
            Object.defineProperty(document, 'visibilityState', {configurable: true, value: 'hidden'});
            document.dispatchEvent(new Event('visibilitychange'));
            return document.hidden === true && document.visibilityState === 'hidden';
          } catch (_) { return false; }
        }"""
    ))
    if not supported:
        report.mark_pending("hidden-tab rendering probe", "engine did not permit a controlled visibility override")
        return
    page.wait_for_timeout(220)
    hidden_frames = raf_count(page)
    report.check(
        "hidden replay stops rendering frames",
        hidden_frames <= 2,
        f"requestAnimationFrame calls while hidden: {hidden_frames}",
    )
    page.evaluate(
        """() => {
          Object.defineProperty(document, 'hidden', {configurable: true, value: false});
          Object.defineProperty(document, 'visibilityState', {configurable: true, value: 'visible'});
          document.dispatchEvent(new Event('visibilitychange'));
        }"""
    )
    page.locator("#play").click()
    page.wait_for_timeout(80)
    report.check("visibility probe cleanup leaves replay paused", page.evaluate("!window.__fallline.getState().playing"))


def exercise_rapid_case(report: EngineReport, page: Any) -> None:
    # Force only the DOM selection action so two real worker requests overlap;
    # the app's request gate must discard the stale result. No result is seeded.
    page.locator("#case-select").select_option("quiet")
    page.locator("#case-select").select_option("challenge", force=True)
    try:
        page.wait_for_function(
            "expected => document.querySelector('#case-select')?.value === expected && "
            "window.__fallline?.getState?.()?.baseline?.config?.impulse === 23.2 && "
            "window.__fallline?.getState?.()?.baseline?.samples?.length > 0 && "
            "!window.__fallline.getState().playing",
            arg="challenge",
            timeout=60000,
        )
        report.check("rapid case changes settle on the final real case", True)
    except Exception as exc:
        report.check("rapid case changes settle on the final real case", False, str(exc))
    controls = ["#case-select", "#view-side", "#view-inspect", "#play", "#restart", "#time"]
    missing = [selector for selector in controls if not page.locator(selector).is_visible()]
    report.check("rapid case changes leave controls visible", not missing, ", ".join(missing))


def exercise_reduced_motion(report: EngineReport, browser: Any, url: str, engine: str) -> None:
    context = browser.new_context(viewport={"width": 390, "height": 844}, reduced_motion="reduce")
    page = context.new_page()
    page_errors: list[str] = []
    console_errors: list[str] = []
    page.on("pageerror", lambda exc: page_errors.append(str(exc)))
    page.on("console", lambda msg: console_errors.append(msg.text) if msg.type == "error" else None)
    context.add_init_script(INIT_SCRIPT)
    try:
        page.goto(url, wait_until="domcontentloaded")
        wait_for_baseline(page)
        report.check(
            "reduced-motion preference is active before load",
            bool(page.evaluate("window.matchMedia('(prefers-reduced-motion: reduce)').matches")),
        )
        before = json_snapshot(page)
        reset_raf_counter(page)
        page.locator("#view-inspect").click()
        page.locator("#intervention-toggle").click()
        page.wait_for_timeout(250)
        report.check(
            "reduced-motion interactions keep the real run immutable",
            snapshot_key(before) == snapshot_key(json_snapshot(page)),
        )
        report.check(
            "reduced-motion presentation does not run a long frame sequence",
            raf_count(page) <= 3,
            f"requestAnimationFrame calls: {raf_count(page)}",
        )
        report.page_errors.extend(page_errors)
        report.console_errors.extend(console_errors)
        check_page_logs(report, f"reduced-motion {engine}")
    except Exception as exc:
        report.errors.append(f"reduced-motion setup: {exc}")
    finally:
        context.close()


def exercise_integrated_chart(report: EngineReport, page: Any) -> None:
    mounted = bool(page.evaluate("!!document.querySelector('#trace-svg [data-trace-layer]')"))
    report.check("native recorded recovery chart is integrated", mounted)
    if not mounted:
        return
    page.evaluate("""() => {
      window.__chartIntegrationNodes = {
        layer: document.querySelector('#trace-svg [data-trace-layer]'),
        path: document.querySelector('#trace-svg [data-trace-path]'),
        cursor: document.querySelector('#trace-svg [data-trace-cursor]')
      };
    }""")
    initial = json_snapshot(page)
    page.locator('#trace-svg').focus()
    page.keyboard.press('End')
    actual = page.evaluate("window.__fallline.getState().time")
    expected = page.evaluate("(() => { const s = window.__fallline.getState(); return Math.max(s.baseline.samples.at(-1).t, s.trial?.samples?.at(-1)?.t ?? 0); })()")
    report.check("chart keyboard seeks an actual final recorded sample", abs(actual - expected) < 1e-9, f"actual={actual}, expected={expected}")
    page.keyboard.press('Home')
    report.check("chart Home seeks the first actual sample", page.evaluate("Math.abs(window.__fallline.getState().time-window.__fallline.getState().baseline.samples[0].t)<1e-9"))
    before_hover = page.evaluate("window.__fallline.getState().time")
    page.locator('#trace-svg').hover(position={"x": 140, "y": 80})
    report.check("chart hover is preview only", page.evaluate("window.__fallline.getState().time") == before_hover)
    after_seek = json_snapshot(page)
    # Seeking deliberately changes the shared replay clock, not the saved run.
    # Still compare every other observed property, including playing and mode.
    report.check("chart seeking preserves the recorded run", initial is not None and after_seek is not None
                 and snapshot_key({**initial, "time": after_seek["time"]}) == snapshot_key(after_seek))
    report.check("chart cursor and hover reuse static SVG nodes", page.evaluate("""() => {
      const stored = window.__chartIntegrationNodes;
      return stored.layer === document.querySelector('#trace-svg [data-trace-layer]')
        && stored.path === document.querySelector('#trace-svg [data-trace-path]');
    }"""))


def exercise_chart_layout(report: EngineReport, page: Any) -> None:
    for width in (320, 390, 1440):
        page.set_viewport_size({"width": width, "height": 1000})
        page.evaluate("document.fonts.ready")
        page.wait_for_timeout(100)
        svg = page.locator("#trace-svg")
        bounds = svg.bounding_box()
        if bounds is None:
            report.check(f"chart {width}px: visible plotting surface", False)
            continue
        svg.hover(position={"x": bounds["width"] - 8, "y": 70})
        metrics = page.evaluate("""() => {
          const svg = document.querySelector('#trace-svg');
          const rect = svg.getBoundingClientRect();
          const visible = element => element.getBoundingClientRect().width > 0
            && getComputedStyle(element).display !== 'none'
            && !element.closest('[hidden]');
          const texts = [...svg.querySelectorAll('text')].filter(visible);
          const sizes = texts.map(element => parseFloat(getComputedStyle(element).fontSize)
            * Math.abs(element.getScreenCTM().a));
          const clipped = texts.filter(element => {
            const box = element.getBoundingClientRect();
            return box.left < rect.left - 1 || box.right > rect.right + 1;
          }).map(element => element.textContent);
          const legends = [...document.querySelectorAll('#trace-svg text, .trace-key span')]
            .filter(visible).filter(element => element.textContent.trim() === 'A / Baseline');
          return {minimumTextSize: Math.min(...sizes), clipped, baselineLegends: legends.length};
        }""")
        report.check(f"chart {width}px: rendered labels are readable at 10.5px or larger",
                     metrics["minimumTextSize"] >= 10.5, json.dumps(metrics))
        report.check(f"chart {width}px: one baseline legend", metrics["baselineLegends"] == 1,
                     json.dumps(metrics))
        report.check(f"chart {width}px: labels and right-edge preview stay within SVG",
                     not metrics["clipped"], json.dumps(metrics))


def run_engine(playwright: Any, engine: str) -> dict[str, Any]:
    report = EngineReport(engine)
    browser = None
    context = None
    try:
        launcher = getattr(playwright, engine)
        browser = launcher.launch(headless=True, args=["--use-angle=swiftshader"] if engine == "chromium" else [])
        context = browser.new_context(viewport={"width": 390, "height": 844})
        context.add_init_script(INIT_SCRIPT)
        page = context.new_page()
        page.on("pageerror", lambda exc: report.page_errors.append(str(exc)))
        page.on("console", lambda msg: report.console_errors.append(msg.text) if msg.type == "error" else None)
        page.goto(ARGS.url, wait_until="domcontentloaded")
        wait_for_baseline(page)
        exercise_layout(report, page, engine)
        exercise_normal_motion(report, page)
        exercise_transport_interruptions(report, page)
        exercise_hidden_motion(report, page)
        exercise_rapid_case(report, page)
        check_page_logs(report, "normal flow")
        exercise_integrated_chart(report, page)
        exercise_chart_layout(report, page)
        exercise_reduced_motion(report, browser, ARGS.url, engine)
    except Exception as exc:
        report.errors.append(str(exc))
    finally:
        if context is not None:
            context.close()
        if browser is not None:
            browser.close()
    return report.finish()


def main() -> int:
    with sync_playwright() as playwright:
        records = [run_engine(playwright, engine) for engine in ENGINES]
    total = sum(len(record["assertions"]) for record in records)
    passed = sum(sum(item["status"] == "pass" for item in record["assertions"]) for record in records)
    failed = sum(sum(item["status"] == "fail" for item in record["assertions"]) for record in records)
    pending = sum(sum(item["status"] == "pending" for item in record["assertions"]) for record in records)
    report = {
        "status": "fail" if failed or any(record["errors"] for record in records) else "partial" if pending else "pass",
        "engines": ENGINES,
        "executedEngineScenarios": len(records),
        "totalAssertions": total,
        "passedAssertions": passed,
        "failedAssertions": failed,
        "pendingAssertions": pending,
        "records": records,
        "limitations": [
            "Motion probes use headless browser frames; they make no FPS claim.",
            "The visibility probe uses a controlled visibilitychange override, not an OS tab switch.",
            "The native chart integration probe exercises keyboard seeks, preview-only hover and persistent SVG nodes.",
            "This is targeted visual/motion QA, not a full assistive-technology or hardware validation audit.",
        ],
    }
    output = OUT / "report.json"
    output.write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(json.dumps({key: report[key] for key in ("status", "engines", "executedEngineScenarios", "totalAssertions", "passedAssertions", "failedAssertions", "pendingAssertions")}, indent=2))
    return 1 if report["status"] == "fail" else 0


if __name__ == "__main__":
    raise SystemExit(main())
