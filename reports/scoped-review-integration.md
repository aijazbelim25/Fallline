# Scoped review integration after renewed authorization

## Scope and current state

The user explicitly authorized the previously blocked local fixes and read-only content scan. No commit, publication, dependency installation, or parent-server shutdown is authorized or performed here. Final rebuilt-browser, video and archive acceptance remain pending while the trace owner and content auditor finish.

## Caption repair: reproduced and fixed

The existing real Chromium caption DOM test was rerun before the production edit. It failed across all six phases at both 1440×900 and 390×844: **12 subtest failures** because the visible div remained empty. The stylesheet and caption shared `data-fallline-demo-caption`.

Changed only the stylesheet marker to `data-fallline-demo-caption-style`. The visible caption keeps the original marker. This removes the first-match collision without changing the recorder workflow or UI source.

## Private-name packaging guard: reproduced and fixed

The packager previously accepted private filenames inside allowed directories even though the release verifier rejected them. A synthetic predicate-only regression failed on **nine private-name cases**, without locating or opening real private inputs.

`included()` now applies the release verifier's private-name policy before any candidate content read. Existing evidence, the portfolio document, `.gitignore` and intentionally public maps remain eligible.

After both repairs:

```bash
PYTHONDONTWRITEBYTECODE=1 FALLLINE_DEMO_TEST_URL=http://127.0.0.1:4168/ py -3.12 -B -m unittest tests/test_package_source.py tests/test_verify_release.py tests/test_demo_recording.py -v
```

**26 tests passed, no failures or skips.** The live worker/export test verified actual trial `fallline-008994598ffc4eb6`, its exact **701 samples**, core `fallline-rom-1.0.1` and independent diagnostic `1.0.3`. No page, console or browser errors or non-loopback requests were recorded. This used the existing served bundle; it is not final rebuilt-release or video acceptance.

## Trace lifecycle app integration: source-bound RED → GREEN

Added three source-bound app tests requiring manual reduced motion, OS reduced motion and hidden-document handling to finish the trace reveal without modifying recorded runs or replay time.

```text
node --test tests/ui-transport-regression.test.mjs
```

Before the app edit: **12 passed, 3 failed**, each with an observed finish count of zero instead of one. Added `ui.traceController?.finishPresentation()` to the existing shared `cancelMotion()` operation. After the edit: **15 passed, 0 failed**, no skips. The separate trace owner is implementing/testing that method; no production rebuild is permitted until that handoff is complete. These tests use the actual app function bodies with a trace fixture and do not prove real trace rendering.

The previously added live built-app transport regression had **55/58 passing**, with the three expected stale Play-label failures against the older bundle. It must be rerun after the final rebuild.

## Numerical invariants refreshed

```text
node scripts/verify_numerics.mjs
py -3.12 studies/reference/05-reference-checks.py
```

Both exited zero: **17 numerical checks** and **11 independent reference tests** passed. Baseline, gear and latency IDs/results remain unchanged. The reduced-order core remains frozen at `fallline-rom-1.0.1`; the separate articulated diagnostic remains `1.0.3`.

## Open gates

- Trace owner: inverse-screen-CTM pointer mapping, finish/cancel behavior, detached callbacks and real-browser regressions.
- Content auditor: actual allowed candidate bytes, source-map embedded contents, contextual classifications and reusable frozen-snapshot rerun.
- Parent: combined full tests/build, three-engine browser/motion/layout/accessibility acceptance, real demo recording and decoded-frame QA, final content scan, fresh archive extraction/runtime verification, and final handoff.
