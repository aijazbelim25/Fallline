"""Check readable stage metadata against the real local application.

The optional --css flag applies the specified stylesheet for an isolated CSS
regression check before a rebuild. A release acceptance run must omit it.
"""
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

from playwright.sync_api import sync_playwright


LEDGER_GEOMETRY = """() => [...document.querySelectorAll('.ledger-row')].map(row => {
    const label = row.querySelector('dt');
    const value = row.querySelector('dd');
    const labelRange = document.createRange(); labelRange.selectNodeContents(label);
    const valueRange = document.createRange(); valueRange.selectNodeContents(value);
    return {
        lens: row.dataset.lens,
        label: label.getBoundingClientRect().toJSON(),
        value: value.getBoundingClientRect().toJSON(),
        labelText: labelRange.getBoundingClientRect().toJSON(),
        valueText: valueRange.getBoundingClientRect().toJSON(),
        row: row.getBoundingClientRect().toJSON(),
    };
})"""


def check_ledger(page, engine, name: str) -> bool:
    geometry = page.evaluate(LEDGER_GEOMETRY)
    passed = bool(geometry) and all(
        item['label']['width'] >= 64
        and item['labelText']['right'] <= item['value']['left'] + 1
        and item['valueText']['left'] >= item['value']['left'] - 1
        and item['valueText']['right'] <= item['row']['right'] + 1
        for item in geometry
    )
    engine['assertions'].append({'name': name, 'passed': passed, 'geometry': geometry})
    return passed


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", default="http://127.0.0.1:4168/")
    parser.add_argument("--engines", default="chromium,firefox,webkit")
    parser.add_argument("--out", default="reports/visual-layout")
    parser.add_argument("--css", type=Path)
    args = parser.parse_args()
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    css = args.css.read_text(encoding="utf-8") if args.css else None
    report = {
        "scope": "source-css regression" if css is not None else "served-build acceptance",
        "cssSha256": hashlib.sha256(css.encode()).hexdigest() if css is not None else None,
        "engines": [],
    }
    failed = False
    with sync_playwright() as playwright:
        for name in [part.strip() for part in args.engines.split(",") if part.strip()]:
            engine = {"engine": name, "assertions": [], "errors": []}
            report["engines"].append(engine)
            browser = None
            try:
                browser_type = getattr(playwright, name)
                launch_args = ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] if name == "chromium" else []
                browser = browser_type.launch(headless=True, args=launch_args)
                page = browser.new_page(viewport={"width": 1440, "height": 1000})
                page.on("pageerror", lambda error, target=engine: target["errors"].append(str(error)))
                page.goto(args.url, wait_until="networkidle")
                page.wait_for_function("!!window.__fallline?.getState()?.baseline", timeout=45000)
                page.evaluate("document.fonts.ready")
                if css is not None:
                    page.add_style_tag(content=css)
                for width, height in [(1440, 1000), (390, 844), (320, 568)]:
                    page.set_viewport_size({"width": width, "height": height})
                    page.evaluate("() => new Promise(requestAnimationFrame)")
                    geometry = page.evaluate("""() => {
                        const box = selector => document.querySelector(selector).getBoundingClientRect().toJSON();
                        return {time: box('#scene-time-readout'), coordinate: box('.stage-coordinate-top'), caption: box('.scene-caption'), gutter: box('.time-gutter'), rows: getComputedStyle(document.querySelector('.folio')).gridTemplateRows};
                    }""")
                    time = geometry["time"]
                    coordinate = geometry["coordinate"]
                    intersection_width = min(time["right"], coordinate["right"]) - max(time["left"], coordinate["left"])
                    intersection_height = min(time["bottom"], coordinate["bottom"]) - max(time["top"], coordinate["top"])
                    passed = intersection_width <= 0 or intersection_height <= 0
                    engine["assertions"].append({
                        "name": f"stage time and orientation labels do not overlap at {width}px",
                        "passed": passed,
                        "geometry": geometry,
                    })
                    failed = failed or not passed
                    ledger_passed = check_ledger(page, engine, f'baseline ledger labels and readouts stay separate at {width}px')
                    failed = failed or not ledger_passed
                    if width >= 1101:
                        gap = geometry["gutter"]["top"] - geometry["caption"]["bottom"]
                        compact = 0 <= gap <= 40
                        engine["assertions"].append({
                            "name": "desktop replay controls follow the specimen without an inflated grid gap",
                            "passed": compact,
                            "gapPx": gap,
                            "gridRows": geometry["rows"],
                        })
                        failed = failed or not compact
                    page.locator("#scene-stage").screenshot(path=str(out / f"{name}_{width}_stage.png"))
                page.set_viewport_size({"width": 1440, "height": 1000})
                page.locator("#repair-gear").click()
                page.wait_for_function("!!window.__fallline?.getState()?.trial?.samples?.length", timeout=60000)
                page.wait_for_function("document.querySelector('#scene-stage').dataset.mode === 'comparison'")
                comparison = page.evaluate("""() => {
                    const box = selector => document.querySelector(selector).getBoundingClientRect().toJSON();
                    return {time: box('#scene-time-readout'), trial: box('#trial-scene-tag .scene-tag')};
                }""")
                time_box, trial_box = comparison["time"], comparison["trial"]
                overlap_x = min(time_box["right"], trial_box["right"]) - max(time_box["left"], trial_box["left"])
                overlap_y = min(time_box["bottom"], trial_box["bottom"]) - max(time_box["top"], trial_box["top"])
                distinct = overlap_x <= 0 or overlap_y <= 0
                engine["assertions"].append({"name": "desktop comparison keeps the time separate from the trial badge", "passed": distinct, "geometry": comparison})
                failed = failed or not distinct
                page.locator("#scene-stage").screenshot(path=str(out / f"{name}_comparison_stage.png"))
                for width, height in [(1440, 1000), (390, 844), (320, 568)]:
                    page.set_viewport_size({'width': width, 'height': height})
                    page.evaluate('() => new Promise(requestAnimationFrame)')
                    ledger_passed = check_ledger(page, engine, f'comparison ledger labels and readouts stay separate at {width}px')
                    failed = failed or not ledger_passed
            except Exception as exc:
                engine["errors"].append(str(exc))
                failed = True
            finally:
                if browser is not None:
                    browser.close()
            if engine["errors"]:
                failed = True
    report["status"] = "fail" if failed else "pass"
    (out / "report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(json.dumps({"status": report["status"], "scope": report["scope"], "report": str(out / "report.json"), "engines": [{"engine": engine["engine"], "checks": len(engine["assertions"]), "failures": [check["name"] for check in engine["assertions"] if not check["passed"]], "errors": engine["errors"]} for engine in report["engines"]]}, indent=2))
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())
