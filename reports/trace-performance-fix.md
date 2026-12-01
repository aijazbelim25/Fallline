# Recovery trace render-path fix

## Changes

- Split static SVG construction from dynamic updates in `src/ui/recovery-trace.mjs`. `setTime`, hover preview changes, and pointer leave now update the existing cursor, preview and readout nodes; they do not rebuild geometry or replace the SVG subtree.
- Rebuild static geometry and chart nodes only when either run identity changes. Replaced short-circuiting identity detection with a complete baseline/trial pass so both stored identities advance on every `setRuns` call. Same-identity `setRuns` only refreshes dynamic nodes.
- Cache the sorted union of recorded sample times on geometry changes and use binary search for nearest rendered-point lookup. Unsorted input samples still resolve to actual recorded samples; no interpolation or synthetic values were introduced.
- Preserve existing event labels, shared domains, guard clipping, seek behavior and reduced-motion gate. Changed SVG touch behavior from `none` to `pan-y` so vertical page scrolling remains allowed.
- Added exact signed-value/sample-identity coverage in `tests/ui-recovery-trace.test.mjs` and a real Chromium DOM regression fixture in `tests/trace_dom_checks.py`.

## RED → GREEN evidence

- Before the split, the browser regression failed with `layer was replaced by setTime`.
- With the old short-circuit identity loop temporarily restored, it failed with `same-run setRuns rebuilt the path`; the complete identity pass fixed it.
- Before enabling `pan-y`, the browser probe observed `touchAction: none`; the regression now verifies `pan-y`.

## Verification

- `node --check src/ui/recovery-trace.mjs`: passed.
- `node --test tests/ui-recovery-trace.test.mjs`: **9 passed, 0 failed**.
- `py -3.12 tests/trace_dom_checks.py`: passed in real Chromium. It verified persistent axis/path/event/cursor/readout/preview nodes across cursor and hover updates, no same-run path/axis/event replacement, sorted keyboard seek to `0.4`, click seek to `0.8`, and `touchAction: pan-y`.
- `npm test`: **88 passed, 0 failed**.
- `git diff --check`: passed (no whitespace errors).

No timing benchmark was taken; the regression verifies DOM identity and interaction behavior rather than claiming a frame-rate gain. The trace controller remains independently exported and is not integrated into the application by this change. No app, CSS, HTML, build script, parent server, or other motion-owner files were edited. No commit was made.
