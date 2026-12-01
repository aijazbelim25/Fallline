"""Browser-harness regression fixtures, not FALLLINE application evidence.

Run with: py -3.12 -m unittest tests/test_browser_harness.py -v
The isolated HTML below deliberately delays a case change to expose stale reads.
"""
from __future__ import annotations

import importlib.util
import unittest
from pathlib import Path

from playwright.sync_api import sync_playwright

SPEC = importlib.util.spec_from_file_location(
    "fallline_browser_harness", Path(__file__).with_name("browser_checks.py")
)
if SPEC is None or SPEC.loader is None:
    raise RuntimeError("Cannot load browser harness")
HARNESS = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(HARNESS)

CASE_FIXTURE = """<!doctype html><html><body>
<select id="case-select" aria-label="Fixture case">
  <option value="quiet" selected>Quiet</option>
  <option value="challenge">Challenge</option>
</select>
<script>
const makeRun = id => ({id, config: {impulse: id === 'quiet' ? 0 : 23.2},
  samples: [{t: 0, x: 0, v: 0}], terminalTime: 0});
const state = {baseline: makeRun('quiet'), trial: null, time: 0,
  dirty: false, playing: false, renderMode: 'fixture'};
window.__fallline = {getState: () => state};
document.querySelector('#case-select').addEventListener('change', event => {
  const next = event.target.value;
  setTimeout(() => {state.baseline = makeRun(next);}, 100);
});
</script></body></html>"""


class BrowserHarnessCaseTransitionTests(unittest.TestCase):
    def test_case_selection_waits_for_its_own_delayed_result(self) -> None:
        helper = getattr(HARNESS, "select_case_and_wait", None)
        self.assertTrue(callable(helper), "case selection must capture the current run before changing it")
        assert helper is not None
        with sync_playwright() as playwright:
            for engine_name in ("chromium", "firefox", "webkit"):
                with self.subTest(engine=engine_name):
                    browser = getattr(playwright, engine_name).launch(headless=True)
                    try:
                        page = browser.new_page()
                        page.set_content(CASE_FIXTURE)
                        result = helper(page, "challenge")
                        self.assertEqual("challenge", result["baseline"]["id"])
                        self.assertEqual(23.2, result["baseline"]["config"]["impulse"])
                        self.assertEqual("challenge", page.locator("#case-select").input_value())
                    finally:
                        browser.close()


if __name__ == "__main__":
    unittest.main()
