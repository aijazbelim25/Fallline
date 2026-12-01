# Demo recorder review repair

## Parent closure after renewed authorization

R1 is repaired: the stylesheet now uses `data-fallline-demo-caption-style`, leaving `data-fallline-demo-caption` exclusive to the visible caption. The parent reran the real Chromium DOM reproducer before changing production code: one test failed across all 12 phase/viewport subtests. After the one-line selector repair, the combined package/verifier/recorder command passed **26 tests**, with no failures or skips:

```bash
PYTHONDONTWRITEBYTECODE=1 FALLLINE_DEMO_TEST_URL=http://127.0.0.1:4168/ py -3.12 -B -m unittest tests/test_package_source.py tests/test_verify_release.py tests/test_demo_recording.py -v
```

The live worker/export check retained the same actual trial ID and exact **701-sample** equality, core `fallline-rom-1.0.1`, and diagnostic `1.0.3`, with no page/console/browser errors or external requests. These checks used the existing served build, not a newly recorded video or final rebuilt release. Final integrated capture and decoded-frame QA remain separate gates.

## Original child report (historical, before renewed authorization)

## Outcome and scope

**R2 repaired and live-tested. R1 is NOT repaired; final capture remains blocked.** Read `reports/release-demo-readiness-review.md` before this work. Only `scripts/record_demo.py`, `tests/test_demo_recording.py`, `docs/DEMO.md`, and this new report were intentionally changed. No final/smoke video, application build, release archive, installation, commit/publication, server lifecycle operation, core/source model change, skill edit, or existing demo-artifact write was performed. Related package/verifier unit tests used disposable synthetic fixtures only.

## R1 — RED reproduced; implementation write not authorized

Added a real Chromium DOM regression covering all six caption phases at 1440×900 and 390×844. It requires the exact nonempty caption, visibility, unchanged stylesheet text and CSS rule count, fixed positioning, pointer-event transparency, viewport fit and idempotent installation.

Command:

```bash
PYTHONDONTWRITEBYTECODE=1 TMPDIR=F:/hermes/cache/scratch TEMP=F:/hermes/cache/scratch TMP=F:/hermes/cache/scratch py -3.12 -B -m unittest tests.test_demo_recording.DemoRecorderBrowserTests.test_caption_is_visible_and_stylesheet_survives_every_phase -v
```

**RED: exit 1, Ran 1 test in 4.336s, failures=12** (six phases × two viewports). The actual caption div stayed empty. The subsequent R1 implementation/green-run tool request was blocked by an approval timeout with `tool_calls_made: 0`; that denied operation was not retried. The stylesheet and caption still share the selector. This is an unresolved acceptance failure, not a completed fix. Parent must obtain authorization, implement the distinct stylesheet/caption target, and rerun the DOM gate before final recording. No caption CSS/DOM success is claimed.

## R2 — RED → GREEN

Extracted the original inline ID/config/list checks into `validate_trial_export` without initially changing behavior, then added negative tests. The unchanged validator accepted empty samples, tiny numeric alterations, nested changes, truncation and reordering.

```bash
PYTHONDONTWRITEBYTECODE=1 TMPDIR=F:/hermes/cache/scratch TEMP=F:/hermes/cache/scratch TMP=F:/hermes/cache/scratch py -3.12 -B -m unittest tests.test_demo_recording.DemoRecorderExportTests -v
```

- **RED:** exit 1, Ran 3 tests in 0.003s, five sample-mutation subtest failures (`RuntimeError not raised`).
- Added exact complete nonempty sample-array equality to the real export path, retaining ID/config checks.
- **GREEN:** same command, exit 0, Ran 3 tests in 0.001s, OK.
- Export facts now initialize ID/config/sample equality flags false and set them true only after validation succeeds.

## Independent diagnostic version — separate RED → GREEN

```bash
PYTHONDONTWRITEBYTECODE=1 TMPDIR=F:/hermes/cache/scratch TEMP=F:/hermes/cache/scratch TMP=F:/hermes/cache/scratch py -3.12 -B -m unittest tests.test_demo_recording.DemoRecorderExportTests.test_export_rejects_wrong_or_missing_independent_diagnostic_version tests.test_demo_recording.DemoRecorderExportTests.test_export_rejects_changed_core_version -v
```

**RED:** exit 1, Ran 2 tests in 0.001s, failures=4: missing/empty/old diagnostic versions and a changed core version were accepted. The validator now requires exported `articulated.model.version == "1.0.3"` and preserves/requires core `fallline-rom-1.0.1`. The expected articulated version and observed export version are separate facts. These tests passed in both final runs below. No core model implementation/version was changed.

## Actual live-worker/export and related checks

```bash
PYTHONDONTWRITEBYTECODE=1 TMPDIR=F:/hermes/cache/scratch TEMP=F:/hermes/cache/scratch TMP=F:/hermes/cache/scratch FALLLINE_DEMO_TEST_URL=http://127.0.0.1:4168/ py -3.12 -B -m unittest tests/test_package_source.py tests/test_verify_release.py tests/test_demo_recording.py -v
```

**Exit 1: Ran 25 tests in 13.185s; failures=12, all in the single unresolved R1 DOM test.** Every other test passed, including the real live worker/B-export check. No skips/errors. Live evidence from the already-running server:

- URL: `http://127.0.0.1:4168/`; one real worker observed.
- Actual B ID: `fallline-008994598ffc4eb6`; complete **701-sample** equality, matching ID/config.
- Empty and altered copies of those actual exported samples were both rejected.
- Exported core: `fallline-rom-1.0.1`; exported independent diagnostic: `1.0.3`.
- Served build hash: `6acaf3070ae50756e678c359c47c9f53b32e48994b11bdf79da21a6004cf3540`.
- Page/console/browser errors and blocked external requests: all empty.
- No video configured; downloaded JSON read from Playwright temporary storage and deleted.

An explicit run excluding only the known-red R1 test verifies the independent work:

```bash
PYTHONDONTWRITEBYTECODE=1 TMPDIR=F:/hermes/cache/scratch TEMP=F:/hermes/cache/scratch TMP=F:/hermes/cache/scratch FALLLINE_DEMO_TEST_URL=http://127.0.0.1:4168/ py -3.12 -B -m unittest tests.test_package_source tests.test_verify_release tests.test_demo_recording.DemoRecorderValidationTests tests.test_demo_recording.DemoRecorderExportTests tests.test_demo_recording.DemoRecorderBrowserTests.test_live_b_export_matches_real_worker_trial_without_recording -v
```

Exit code: **0**. Exact stdout:

```text
test_archive_contains_source_and_rejects_private_or_recursive_files (tests.test_package_source.SourcePackageTests.test_archive_contains_source_and_rejects_private_or_recursive_files) ... ok
test_archive_excludes_database_log_and_archive_families_but_keeps_evidence (tests.test_package_source.SourcePackageTests.test_archive_excludes_database_log_and_archive_families_but_keeps_evidence) ... ok
test_archive_rejects_case_insensitive_duplicate_names (tests.test_verify_release.ReleaseVerifierFixtureTests.test_archive_rejects_case_insensitive_duplicate_names) ... ok
test_archive_rejects_traversal_duplicates_symlinks_and_private_paths (tests.test_verify_release.ReleaseVerifierFixtureTests.test_archive_rejects_traversal_duplicates_symlinks_and_private_paths) ... ok
test_archive_rejects_unlisted_files_and_hash_mismatches (tests.test_verify_release.ReleaseVerifierFixtureTests.test_archive_rejects_unlisted_files_and_hash_mismatches) ... ok
test_archive_rejects_windows_drive_segments_inside_root (tests.test_verify_release.ReleaseVerifierFixtureTests.test_archive_rejects_windows_drive_segments_inside_root) ... ok
test_canonical_json_is_stable_for_key_order (tests.test_verify_release.ReleaseVerifierFixtureTests.test_canonical_json_is_stable_for_key_order) ... ok
test_extract_accepts_an_already_allocated_isolated_directory (tests.test_verify_release.ReleaseVerifierFixtureTests.test_extract_accepts_an_already_allocated_isolated_directory) ... ok
test_manifest_rejects_malformed_duplicate_and_missing_rows (tests.test_verify_release.ReleaseVerifierFixtureTests.test_manifest_rejects_malformed_duplicate_and_missing_rows) ... ok
test_valid_manifest_hashes_all_regular_files_and_allows_root_gitignore (tests.test_verify_release.ReleaseVerifierFixtureTests.test_valid_manifest_hashes_all_regular_files_and_allows_root_gitignore) ... ok
test_work_directory_must_be_inside_managed_scratch (tests.test_verify_release.ReleaseVerifierFixtureTests.test_work_directory_must_be_inside_managed_scratch) ... ok
test_build_provenance_contains_hashes_of_served_manifest_and_assets (tests.test_demo_recording.DemoRecorderValidationTests.test_build_provenance_contains_hashes_of_served_manifest_and_assets) ... ok
test_build_provenance_rejects_declared_size_mismatch (tests.test_demo_recording.DemoRecorderValidationTests.test_build_provenance_rejects_declared_size_mismatch) ... ok
test_caption_lookup_is_explicit_and_short (tests.test_demo_recording.DemoRecorderValidationTests.test_caption_lookup_is_explicit_and_short) ... ok
test_cli_supports_smoke_output_directory_and_label (tests.test_demo_recording.DemoRecorderValidationTests.test_cli_supports_smoke_output_directory_and_label) ... ok
test_validate_clean_facts_fails_closed_for_runtime_errors (tests.test_demo_recording.DemoRecorderValidationTests.test_validate_clean_facts_fails_closed_for_runtime_errors) ... ok
test_validate_trial_pair_accepts_only_the_real_gear_change (tests.test_demo_recording.DemoRecorderValidationTests.test_validate_trial_pair_accepts_only_the_real_gear_change) ... ok
test_validate_trial_pair_rejects_physics_changes (tests.test_demo_recording.DemoRecorderValidationTests.test_validate_trial_pair_rejects_physics_changes) ... ok
test_export_accepts_exact_trial_identity_config_and_all_samples (tests.test_demo_recording.DemoRecorderExportTests.test_export_accepts_exact_trial_identity_config_and_all_samples) ... ok
test_export_rejects_changed_core_version (tests.test_demo_recording.DemoRecorderExportTests.test_export_rejects_changed_core_version) ... ok
test_export_rejects_empty_or_altered_sample_arrays (tests.test_demo_recording.DemoRecorderExportTests.test_export_rejects_empty_or_altered_sample_arrays) ... ok
test_export_rejects_wrong_or_missing_independent_diagnostic_version (tests.test_demo_recording.DemoRecorderExportTests.test_export_rejects_wrong_or_missing_independent_diagnostic_version) ... ok
test_export_rejects_wrong_run_id_or_config (tests.test_demo_recording.DemoRecorderExportTests.test_export_rejects_wrong_run_id_or_config) ... ok
test_live_b_export_matches_real_worker_trial_without_recording (tests.test_demo_recording.DemoRecorderBrowserTests.test_live_b_export_matches_real_worker_trial_without_recording) ... ok

----------------------------------------------------------------------
Ran 24 tests in 10.948s

OK
{"articulated": "1.0.3", "build_hash": "6acaf3070ae50756e678c359c47c9f53b32e48994b11bdf79da21a6004cf3540", "core": "fallline-rom-1.0.1", "errors": {"blocked_external_requests": [], "browser_errors": [], "console_errors": [], "page_errors": []}, "live_demo_export_test": "pass", "sample_count": 701, "trial_id": "fallline-008994598ffc4eb6", "url": "http://127.0.0.1:4168/", "video_recorded": false, "worker_count": 1}
```

These checks exercise the existing served bundle, not a newly built/integrated release. Historical `reports/demo` evidence was not refreshed. The R1 approval/fix, all-green combined gate, parent integrated rebuild, final video/frame QA, privacy/archive verification and final release remain open.
