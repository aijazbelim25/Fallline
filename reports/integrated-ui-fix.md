# Integrated UI completion and rebuilt-asset verification

## Implemented

- Replaced the interim in-app plot with the actual `createRecoveryTrace` controller. Baseline/trial payloads feed `setRuns`; the shared replay clock feeds `setTime`; chart seeks call the existing replay setter with recorded sample times. Case resets destroy the old controller before removing its SVG.
- Preserved static chart paths/layers during cursor and hover updates. Hover previews do not seek or replace the recorded run.
- Removed the duplicate external chart legend. Increased chart text from 9 to 12 SVG units, used a responsive 320 × 206 aspect ratio, separated header/readout/plot rows, and kept the right-edge preview inside the plotting area using its measured text width.
- Corrected endpoint tick anchoring to use the existing epsilon rather than exact equality against rounded tick values.
- Kept timeline ticks on one line, with start/end labels anchored inside their axis.
- Stopped hidden-page rendering: the draw scheduler refuses hidden work, playback draws in its existing frame instead of allocating a second overwritten RAF handle, and the visibility handler completes presentation transitions without requesting a draw before pausing the Anime.js engine.

No numerical core, solver settings, samples, configurations, joint limits, or certificate criteria were changed by this integration. The reduced-order core remains `fallline-rom-1.0.1`; the separately corrected articulated diagnostic is `1.0.3`.

## RED → GREEN evidence and test corrections

The existing native-chart integration check initially failed against the interim built application. After wiring the controller, the chart existed and keyboard/hover/node-persistence behavior ran against the real worker-produced baseline.

Two initial test assumptions were corrected rather than treated as production defects:

- A chart seek deliberately changes replay time. Its immutability assertion now permits only that time change and still compares all other observed run/configuration/sample/event/playback/render-mode properties.
- The Pause button has finite 170 ms tactile feedback. The idle-loop probe waits for that finite transition and the following engine cleanup ticks, then retains a strict at-most-one-frame bound over the measured idle window. It does not permit a continuing replay loop.
- Reduced-motion cancellation is measured after the checkbox takes effect, not across browser actionability waits before it. The check now also asserts zero active presentation transitions and tightens the subsequent RAF bound from 20 to 3.

The hidden lifecycle RED report recorded hidden RAF callbacks before the repair. Chromium's refined lifecycle run had 38/40 passing, with paused-engine cleanup and hidden work still failing. The corrected lifecycle passed in all three engines.

New chart readability/duplication/clipping checks first failed 7 of 50 assertions in Chromium (`reports/local-chart-readability-red/report.json`). After the font/layout/legend changes, the sole remaining failure was the rounded terminal tick at 320 px; epsilon-based end anchoring removed it. Timeline containment checks then reproduced four failures at the four requested viewport sizes (`reports/local-timeline-labels-red/report.json`: 50/54 passing) before the nowrap/endpoint-anchor fix.

## Final parent-run checks

These results exercise the rebuilt application, without source-CSS injection:

| Command / evidence | Observed result |
| --- | --- |
| `npm test` | 91 passed, 0 failed, 0 skipped |
| `npm run build` | Successful |
| `py -3.12 tests/motion_checks.py --engines chromium,firefox,webkit --out reports/integrated-motion` | 162/162 assertions, 0 pending |
| `py -3.12 tests/accessibility_checks.py --engines chromium,firefox,webkit --out reports/integrated-accessibility` | All four test methods passed across the selected engines |
| `py -3.12 tests/browser_checks.py --engines chromium,firefox,webkit --out reports/integrated-browser` | 128 assertions passed per engine, no failures/errors |
| `py -3.12 tests/visual_layout_checks.py --engines chromium,firefox,webkit --out reports/integrated-layout` | 5/5 served-build checks per engine |
| `py -3.12 tests/trace_dom_checks.py` | Static-node persistence, sorted keyboard seek, click seek and `pan-y` checks passed |
| `py -3.12 studies/reference/05-reference-checks.py` | 11/11 passed |
| `node scripts/verify_numerics.mjs` | 17/17 passed; core version unchanged |
| `git diff --check` | Exit 0 |

The recorded motion checks include chart labels at least 10.5 rendered pixels at 320, 390 and 1440 px; one baseline legend; containment of labels/right-edge previews; no horizontal overflow at 320 × 568, 390 × 844, 768 × 1024 and 1440 × 900; timeline label containment; reduced-motion and hidden-page behavior; and actual recorded-sample seeking. These are bounded checks, not a comprehensive accessibility conformance or performance benchmark.

## Tested build identities

SHA-256, rechecked after the test campaign:

- `dist/assets/app.js`: `a753b4f6f59833590a04bcc872892a2aa31a8b03c41328e28b3be37aa8cef4e2`
- `dist/assets/app.css`: `c0480d072376b812321a90e35e9b1707bb0560e854075b5dc97e0b502acb258a`
- `dist/assets/worker.js`: `65f2184dcc3351e0911d7310e5c1520f2d798b5cc39a871164551ee5f510bf0f`

An earlier browser-helper screenshot captured an apparently empty specimen. Inspection of the actual Playwright Chromium evidence confirmed a visible shaded schematic biped, feet, root marker and ground references. Renderer mode alone is not visual proof; the representative rendered screenshots remain necessary evidence.

## Remaining release work

Independent review handoffs must be reconciled with this newer built identity. Documentation must receive final acceptance references. A final real browser demo still needs recording and decoded-frame inspection. The source archive must be created from the frozen deliverable, inspected, extracted and verified independently before release completion is claimed. No commit or publication was performed.
