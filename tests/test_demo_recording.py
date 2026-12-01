"""Recorder validation and browser DOM checks; no video is recorded by tests."""
from __future__ import annotations

import hashlib
import importlib.util
import copy
import json
import os
import unittest
from pathlib import Path


SPEC = importlib.util.spec_from_file_location(
    "fallline_record_demo", Path(__file__).parents[1] / "scripts" / "record_demo.py"
)
if SPEC is None or SPEC.loader is None:
    raise RuntimeError("Cannot load demo recorder")
RECORDER = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(RECORDER)


class DemoRecorderValidationTests(unittest.TestCase):
    def test_build_provenance_contains_hashes_of_served_manifest_and_assets(self) -> None:
        manifest_bytes = b'{"outputs":[{"file":"assets/app.js","bytes":3}]}'
        assets = {"assets/app.js": b"abc"}

        provenance = RECORDER.make_build_provenance(
            {"outputs": [{"file": "assets/app.js", "bytes": 3}], "inputs": ["src/ui/app.mjs"]},
            manifest_bytes,
            assets,
        )

        self.assertEqual(hashlib.sha256(manifest_bytes).hexdigest(), provenance["manifest_sha256"])
        self.assertEqual(hashlib.sha256(b"abc").hexdigest(), provenance["outputs"][0]["sha256"])
        self.assertEqual(3, provenance["outputs"][0]["bytes"])
        self.assertTrue(provenance["build_hash"])

    def test_build_provenance_rejects_declared_size_mismatch(self) -> None:
        with self.assertRaisesRegex(ValueError, "size"):
            RECORDER.make_build_provenance(
                {"outputs": [{"file": "assets/app.js", "bytes": 4}]},
                b"manifest",
                {"assets/app.js": b"abc"},
            )

    def test_validate_trial_pair_accepts_only_the_real_gear_change(self) -> None:
        baseline = {
            "id": "baseline",
            "modelVersion": RECORDER.CORE_MODEL_VERSION,
            "samples": [{"t": 0}],
            "config": {"impulse": 23.2, "gearRatio": 12},
        }
        trial = {
            "id": "trial",
            "modelVersion": RECORDER.CORE_MODEL_VERSION,
            "samples": [{"t": 0}],
            "config": {"impulse": 23.2, "gearRatio": 15},
        }

        RECORDER.validate_trial_pair(baseline, trial, "baseline", {"found": True})

    def test_validate_trial_pair_rejects_physics_changes(self) -> None:
        baseline = {
            "id": "baseline",
            "modelVersion": RECORDER.CORE_MODEL_VERSION,
            "samples": [{"t": 0}],
            "config": {"impulse": 23.2, "gearRatio": 12},
        }
        trial = {
            "id": "trial",
            "modelVersion": RECORDER.CORE_MODEL_VERSION,
            "samples": [{"t": 0}],
            "config": {"impulse": 24.0, "gearRatio": 15},
        }

        with self.assertRaisesRegex(RuntimeError, "unexpected design fields"):
            RECORDER.validate_trial_pair(baseline, trial, "baseline", {"found": True})

    def test_validate_clean_facts_fails_closed_for_runtime_errors(self) -> None:
        for field in ("page_errors", "console_errors", "blocked_external_requests"):
            with self.subTest(field=field):
                facts = {"page_errors": [], "console_errors": [], "blocked_external_requests": []}
                facts[field] = ["one error"]
                with self.assertRaisesRegex(RuntimeError, field):
                    RECORDER.validate_clean_facts(facts)

    def test_caption_lookup_is_explicit_and_short(self) -> None:
        caption = RECORDER.caption_for("repair-running")
        self.assertIn("gear repair", caption.lower())
        self.assertLessEqual(len(caption), 90)
        with self.assertRaises(KeyError):
            RECORDER.caption_for("unknown")

    def test_cli_supports_smoke_output_directory_and_label(self) -> None:
        args = RECORDER.parse_args(["--out-dir", "reports/local-demo-recorder-smoke", "--label", "smoke"])
        self.assertEqual(Path("reports/local-demo-recorder-smoke"), args.out_dir)
        self.assertEqual("smoke", args.label)


class DemoRecorderExportTests(unittest.TestCase):
    @staticmethod
    def trial_fixture() -> dict:
        return {
            "id": "worker-trial-b",
            "modelVersion": RECORDER.CORE_MODEL_VERSION,
            "config": {"impulse": 23.2, "gearRatio": 15},
            "samples": [
                {"t": 0, "x": 0.125, "diagnostic": {"valid": True}},
                {"t": 0.01, "x": 0.126, "diagnostic": {"valid": True}},
            ],
            "articulated": {"model": {"version": "1.0.3"}},
        }

    def test_export_accepts_exact_trial_identity_config_and_all_samples(self) -> None:
        trial = self.trial_fixture()
        RECORDER.validate_trial_export(copy.deepcopy(trial), trial)

    def test_export_rejects_empty_or_altered_sample_arrays(self) -> None:
        trial = self.trial_fixture()
        altered = copy.deepcopy(trial["samples"])
        altered[1]["x"] += 0.000000001
        nested_change = copy.deepcopy(trial["samples"])
        nested_change[0]["diagnostic"]["valid"] = False
        for samples in ([], altered, nested_change, trial["samples"][:1], trial["samples"][::-1]):
            with self.subTest(samples=samples):
                payload = copy.deepcopy(trial)
                payload["samples"] = samples
                with self.assertRaisesRegex(RuntimeError, "samples"):
                    RECORDER.validate_trial_export(payload, trial)

    def test_export_rejects_wrong_or_missing_independent_diagnostic_version(self) -> None:
        trial = self.trial_fixture()
        for articulated in (None, {}, {"model": {"version": "1.0.2"}}):
            with self.subTest(articulated=articulated):
                payload = copy.deepcopy(trial)
                payload["articulated"] = articulated
                with self.assertRaisesRegex(RuntimeError, r"diagnostic.*1\.0\.3"):
                    RECORDER.validate_trial_export(payload, trial)

    def test_export_rejects_changed_core_version(self) -> None:
        trial = self.trial_fixture()
        payload = copy.deepcopy(trial)
        payload["modelVersion"] = "fallline-rom-1.0.3"
        with self.assertRaisesRegex(RuntimeError, "core"):
            RECORDER.validate_trial_export(payload, trial)

    def test_export_rejects_wrong_run_id_or_config(self) -> None:
        trial = self.trial_fixture()
        for field, value in (("id", "baseline"), ("config", {"impulse": 24, "gearRatio": 15})):
            with self.subTest(field=field):
                payload = copy.deepcopy(trial)
                payload[field] = value
                with self.assertRaises(RuntimeError):
                    RECORDER.validate_trial_export(payload, trial)


@unittest.skipIf(RECORDER.sync_playwright is None, "Python Playwright is not installed")
class DemoRecorderBrowserTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.playwright = RECORDER.sync_playwright().start()
        cls.addClassCleanup(cls.playwright.stop)
        try:
            cls.browser = cls.playwright.chromium.launch(
                headless=True, args=["--use-angle=swiftshader"]
            )
        except Exception as exc:
            if "Executable doesn't exist" in str(exc):
                raise unittest.SkipTest("Playwright Chromium is not installed") from exc
            raise
        cls.addClassCleanup(cls.browser.close)

    def setUp(self) -> None:
        self.context = self.browser.new_context(
            viewport={"width": 1440, "height": 900}, service_workers="block"
        )
        self.addCleanup(self.context.close)
        self.page = self.context.new_page()

    def test_live_b_export_matches_real_worker_trial_without_recording(self) -> None:
        url = os.environ.get("FALLLINE_DEMO_TEST_URL")
        if not url:
            self.skipTest("Set FALLLINE_DEMO_TEST_URL to an existing loopback app server")
        RECORDER.require_local_url(url)
        provenance = RECORDER.fetch_build_provenance(url)
        self.assertTrue(provenance["build_hash"])
        facts = {field: [] for field in RECORDER.RUNTIME_ERROR_FIELDS}
        workers = []

        def local_only(route) -> None:
            parts = RECORDER.urlsplit(route.request.url)
            if parts.scheme in {"data", "blob"} or (
                parts.scheme in {"http", "https"}
                and parts.hostname in {"127.0.0.1", "localhost", "::1"}
            ):
                route.continue_()
            else:
                facts["blocked_external_requests"].append(route.request.url)
                route.abort("blockedbyclient")

        self.context.route("**/*", local_only)
        page = self.page
        page.on("worker", lambda worker: workers.append(worker.url))
        page.on("pageerror", lambda exc: facts["page_errors"].append(str(exc)))
        page.on("console", lambda msg: facts["console_errors"].append(msg.text) if msg.type == "error" else None)
        page.on("crash", lambda: facts["browser_errors"].append("Page crashed"))
        response = page.goto(url, wait_until="domcontentloaded", timeout=30_000)
        self.assertIsNotNone(response)
        self.assertEqual(200, response.status)
        page.wait_for_function(
            "() => window.__fallline?.getState?.().baseline?.samples?.length > 0",
            timeout=120_000,
        )
        baseline = page.evaluate("window.__fallline.getState().baseline")
        self.assertEqual("challenge", page.locator("#case-select").input_value())
        page.locator("#repair-gear").click()
        page.wait_for_function(
            "() => window.__fallline.getState().repair?.found === true",
            timeout=120_000,
        )
        state = page.evaluate("window.__fallline.getState()")
        trial = page.evaluate(RECORDER.FIND_RUN_JS, state["repair"])
        RECORDER.validate_trial_pair(baseline, trial, baseline["id"], state["repair"])
        self.assertTrue(workers, "The live app must create a real worker")
        page.locator('input[name="active-view"][value="b"]').check()
        with page.expect_download(timeout=15_000) as download_info:
            page.locator("#export-menu-button").click()
            page.locator("#export-json").click()
        download = download_info.value
        payload = json.loads(Path(download.path()).read_text(encoding="utf-8-sig"))
        RECORDER.validate_trial_export(payload, trial)
        self.assertEqual(trial["id"], payload["id"])
        self.assertEqual(trial["config"], payload["config"])
        self.assertEqual(trial["samples"], payload["samples"])
        for samples in ([], copy.deepcopy(payload["samples"])):
            if samples:
                samples[-1]["t"] += 0.000000001
            altered = {**payload, "samples": samples}
            with self.assertRaisesRegex(RuntimeError, "samples"):
                RECORDER.validate_trial_export(altered, trial)
        download.delete()
        RECORDER.validate_clean_facts(facts)
        print(json.dumps({
            "live_demo_export_test": "pass",
            "url": url,
            "build_hash": provenance["build_hash"],
            "worker_count": len(workers),
            "trial_id": trial["id"],
            "sample_count": len(trial["samples"]),
            "core": payload["modelVersion"],
            "articulated": payload["articulated"]["model"]["version"],
            "errors": facts,
            "video_recorded": False,
        }, sort_keys=True))

    def test_caption_is_visible_and_stylesheet_survives_every_phase(self) -> None:
        page = self.page
        page.set_content("<html><head></head><body></body></html>")
        RECORDER.install_captions(page)
        RECORDER.install_captions(page)  # Installation must remain idempotent.
        self.assertEqual(1, page.locator("style").count())
        caption = page.locator("div[data-fallline-demo-caption]")
        self.assertEqual(1, caption.count())
        css = page.locator("style").text_content()
        self.assertTrue(css.strip())
        rule_count = page.evaluate("document.styleSheets[0].cssRules.length")
        self.assertGreater(rule_count, 0)
        for viewport in ({"width": 1440, "height": 900}, {"width": 390, "height": 844}):
            page.set_viewport_size(viewport)
            for phase, text in RECORDER.CAPTIONS.items():
                with self.subTest(viewport=viewport, phase=phase):
                    RECORDER.set_caption(page, phase)
                    self.assertEqual(text, caption.text_content())
                    self.assertTrue(caption.is_visible())
                    self.assertEqual(css, page.locator("style").text_content())
                    self.assertEqual(rule_count, page.evaluate("document.styleSheets[0].cssRules.length"))
                    style = caption.evaluate("node => ({position: getComputedStyle(node).position, pointerEvents: getComputedStyle(node).pointerEvents})")
                    self.assertEqual({"position": "fixed", "pointerEvents": "none"}, style)
                    box = caption.bounding_box()
                    self.assertIsNotNone(box)
                    self.assertGreater(box["width"], 0)
                    self.assertGreater(box["height"], 0)
                    self.assertGreaterEqual(box["x"], 0)
                    self.assertGreaterEqual(box["y"], 0)
                    self.assertLessEqual(box["x"] + box["width"], viewport["width"])
                    self.assertLessEqual(box["y"] + box["height"], viewport["height"])


if __name__ == "__main__":
    unittest.main()
