"""Focused live-app accessibility regressions; not hardware validation."""
import argparse
from contextlib import contextmanager
import json
from pathlib import Path
import sys
import unittest
from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--url', default='http://127.0.0.1:4168')
parser.add_argument('--engines', default='chromium,firefox,webkit')
parser.add_argument('--out', default='reports/accessibility')
ARGS, REMAINING = parser.parse_known_args()
ENGINES = ARGS.engines.split(',')
OUT = Path(ARGS.out)
OUT.mkdir(parents=True, exist_ok=True)
RECORDS = []

class AccessibilityChecks(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.playwright = sync_playwright().start()

    @classmethod
    def tearDownClass(cls):
        cls.playwright.stop()

    @contextmanager
    def application(self, engine):
        launcher = getattr(self.playwright, engine)
        browser = launcher.launch(headless=True, args=['--use-angle=swiftshader'] if engine == 'chromium' else [])
        context = browser.new_context(viewport={'width': 390, 'height': 844})
        page = context.new_page()
        record = {'scenario': self._testMethodName, 'engine': engine, 'status': 'pass'}
        try:
            page.goto(ARGS.url, wait_until='domcontentloaded')
            page.wait_for_function('() => window.__fallline?.getState().baseline?.samples?.length > 0', timeout=60000)
            yield page
        except Exception as exc:
            record.update(status='fail', error=str(exc))
            page.screenshot(path=str(OUT / f'{engine}_{self._testMethodName}.png'), full_page=True)
            raise
        finally:
            RECORDS.append(record)
            context.close()
            browser.close()

    def test_sample_table_uses_one_tab_stop_and_arrow_navigation(self):
        for engine in ENGINES:
            with self.subTest(engine=engine), self.application(engine) as page:
                self.assertEqual(page.locator('#sample-table tbody tr[tabindex="0"]').count(), 1)
                row = page.locator('#sample-table tbody tr[tabindex="0"]')
                row.focus()
                row.press('Home')
                page.keyboard.press('ArrowDown')
                page.keyboard.press('Enter')
                expected = page.evaluate('window.__fallline.getState().baseline.samples[1].t')
                self.assertAlmostEqual(page.evaluate('window.__fallline.getState().time'), expected, places=8)
                self.assertEqual(page.locator('#sample-table tbody tr[tabindex="0"]').count(), 1)
                self.assertTrue(page.locator('#sample-table tbody tr').nth(1).evaluate('el => el === document.activeElement'))
                page.keyboard.press('End')
                self.assertTrue(page.locator('#sample-table tbody tr').last.evaluate('el => el === document.activeElement'))

    def test_small_ledger_annotations_meet_normal_text_contrast(self):
        for engine in ENGINES:
            with self.subTest(engine=engine), self.application(engine) as page:
                ratios = page.locator('.ledger-row small').first.evaluate('''el => {
                  const rgb = c => c.startsWith('#') ? [1,3,5].map(i=>parseInt(c.slice(i,i+2),16)) : c.match(/[0-9.]+/g).slice(0,3).map(Number);
                  const luminance = c => rgb(c).map(v=>{v/=255;return v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4}).reduce((a,v,i)=>a+v*[0.2126,0.7152,0.0722][i],0);
                  const text = luminance(getComputedStyle(el).color);
                  const style = getComputedStyle(document.documentElement);
                  return ['--gutter','--paper','--plate'].map(name=>{const bg=luminance(style.getPropertyValue(name).trim());return (Math.max(text,bg)+0.05)/(Math.min(text,bg)+0.05)});
                }''')
                self.assertGreaterEqual(min(ratios), 4.5, ratios)

    def test_recorded_events_keep_button_semantics_and_selected_state(self):
        for engine in ENGINES:
            with self.subTest(engine=engine), self.application(engine) as page:
                button = page.locator('#event-list .event-item').nth(1)
                self.assertNotEqual(button.get_attribute('role'), 'listitem')
                self.assertIn(button.get_attribute('aria-pressed'), ['true', 'false'])
                button.focus()
                button.press('Enter')
                selected = page.locator('#event-list .event-item[aria-pressed="true"]')
                self.assertEqual(selected.count(), 1)
                self.assertTrue(selected.evaluate('el => el === document.activeElement'))

    def test_model_drawer_contains_focus_and_restores_background(self):
        for engine in ENGINES:
            with self.subTest(engine=engine), self.application(engine) as page:
                page.locator('#model-details').click()
                drawer = page.locator('#model-drawer')
                self.assertEqual(drawer.get_attribute('role'), 'dialog')
                self.assertEqual(drawer.get_attribute('aria-modal'), 'true')
                self.assertTrue(page.locator('main').evaluate('el => el.inert'))
                for key in ['Tab'] * 5 + ['Shift+Tab'] * 5:
                    page.keyboard.press(key)
                    self.assertTrue(drawer.evaluate('el => el.contains(document.activeElement)'), key)
                page.locator('#model-details').evaluate('el => el.focus()')
                self.assertTrue(drawer.evaluate('el => el.contains(document.activeElement)'))
                page.keyboard.press('Escape')
                self.assertTrue(drawer.is_hidden())
                self.assertFalse(page.locator('main').evaluate('el => el.inert'))
                self.assertEqual(page.evaluate('document.activeElement.id'), 'model-details')

if __name__ == '__main__':
    suite = unittest.defaultTestLoader.loadTestsFromTestCase(AccessibilityChecks)
    result = unittest.TextTestRunner(verbosity=2).run(suite)
    report = {'status': 'pass' if result.wasSuccessful() else 'fail', 'engines': ENGINES, 'scenarios': result.testsRun, 'executedEngineScenarios': len(RECORDS), 'records': RECORDS, 'limitations': 'Focused keyboard, semantics and contrast regressions only; not a full assistive-technology audit.'}
    (OUT / 'report.json').write_text(json.dumps(report, indent=2) + '\n', encoding='utf-8')
    sys.exit(0 if result.wasSuccessful() else 1)
