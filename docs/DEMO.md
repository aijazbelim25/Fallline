# FALLLINE browser demo

The recorder drives the real FALLLINE UI against an already-running loopback server. It does **not** start, restart, or stop that server. Use Python 3.12 Playwright Chromium with SwiftShader, and run the build first when preparing the redesigned final artifact:

```text
npm run build
py -3.12 scripts/record_demo.py --url http://127.0.0.1:4168/ --out-dir reports/demo-redesign --label final
```

The integrated final recording is `reports/demo-redesign/fallline-demo.webm`, with its exact B export and served-build facts beside it. It was recorded after the repaired rebuild, probes as 1440×900 VP9 at 25 fps for 19.44 seconds, and decodes successfully with FFmpeg. Decoded sampled frames were inspected for captions, real replay UI and the narrow B view. The narrow sample shows part of the B specimen, not a full-height mobile specimen demonstration. The older `reports/demo/` remains historical **pre-redesign** evidence and was not overwritten.

For a short check against the current/old bundle, keep the result separate and explicitly mark it as smoke evidence:

```text
py -3.12 scripts/record_demo.py --url http://127.0.0.1:4168/ --out-dir reports/local-demo-recorder-smoke --label smoke
```

`reports/local-demo-recorder-smoke/` is ignored from the source archive. A smoke recording must never be copied into `reports/demo/` or described as the redesigned final demo.

## Recorded workflow

The operations are real UI actions against the running application:

1. Load the challenge case and wait for worker-generated baseline samples.
2. Seek and briefly play that baseline.
3. Request gear repair and wait for a successful worker result with a new run ID and samples. The recorder fails unless the original impulse is unchanged and the only changed configuration field is the actual gear ratio (`12` to `15` when the worker reports that change).
4. Replay A and B at one shared time in the common interval.
5. Export selected B as JSON and require its ID, configuration, and complete nonempty sample list to equal the actual worker trial exactly. Empty, truncated, reordered, or altered samples fail; there is no tolerance or sample-subset comparison. The export must retain core `fallline-rom-1.0.1` and independently report `articulated.model.version == "1.0.3"`.
6. Show the selected B view at a narrow viewport, then return to the recording viewport.

The recorder injects a small clearly demo-only caption overlay before these actions, with each caption changed immediately before its corresponding workflow step so it is captured in the browser video. The stylesheet and caption have distinct selectors; the real DOM gate passes for every caption at desktop and narrow sizes. See `reports/demo-recorder-review-fix.md`. There are no externally timed subtitle files, synthetic poses, fabricated scientific values, or tweened worker results.

## Closed-world and provenance checks

The run fails closed if any of these are observed: uncaught page errors, console errors, page crashes, or attempted non-loopback requests. The facts file is written with `status: "fail"` and no current recording is finalized when a check fails.

Before opening Chromium, the recorder fetches `build-manifest.json` from the supplied loopback URL and fetches every declared output. `fallline-demo-facts.json` records the served manifest hash, per-output SHA-256 hashes, the combined `build_hash`, and the manifest's source inputs. This is actual built-asset provenance, not a hardcoded screen version. The observed core/model versions are retained separately from the build hash.

## Focused regression checks (no video)

```bash
PYTHONDONTWRITEBYTECODE=1 py -3.12 -B -m unittest tests/test_demo_recording.py -v
FALLLINE_DEMO_TEST_URL=http://127.0.0.1:4168/ PYTHONDONTWRITEBYTECODE=1 py -3.12 -B -m unittest tests.test_demo_recording.DemoRecorderBrowserTests.test_live_b_export_matches_real_worker_trial_without_recording -v
```

The DOM check uses isolated Chromium to require nonempty visible captions, retained CSS text/rules, fixed positioning, and viewport fit for every phase at desktop and narrow sizes. It reproduced R1 before the selector fix and passes after it. Browser checks skip only when Python Playwright/Chromium is unavailable; the live check also requires the explicit loopback URL. It uses real worker repair, B-selection and JSON-export UI actions, checks every sample against the live trial, and rejects empty/altered copies. It creates no video or persistent demo artifact and never manages the server. The facts export equality flags default to false and become true only after validation; the observed exported diagnostic version is recorded separately from the expected versions.

## Outputs

A successful run writes under the selected output directory:

- `fallline-demo.webm` — Playwright Chromium video with the in-browser captions.
- `fallline-demo-b.json` — the downloaded B-run export verified against the worker result.
- `fallline-demo-facts.json` — artifact label, dynamic build provenance, observed run/model IDs, sample counts, caption mode, replay/export facts, and error lists.

The recording remains a browser demonstration of an inspectable local simulation. It is not a physical robot, hardware test, or real-world performance claim.

