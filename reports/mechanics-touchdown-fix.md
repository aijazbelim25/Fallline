# Touchdown IK branch continuity fix

## Finding

`auditRun` correctly split derivative stencils at touchdown, but its IK unwrapping used the same segment condition. With a touchdown at `0.45 s` between `0.43 s` and `0.46 s` samples, the canonical post-touchdown `q1` branch could reset below `-π` and hide a real continuous `q1Max = π` crossing.

## Correction

- Kept `buildSegments` and all derivative stencils segmented at touchdown.
- Added a separate touchdown-boundary IK continuity check using the run's actual `swingFoot` and `stanceFoot` fields. When the post-contact source identifies the exchanged foot through matching values, the prior IK branch is carried across the segment boundary before joint limits are applied.
- A distinct next swing limb, represented by different post-contact `swingFoot` and `stanceFoot` values, retains its canonical branch and is not indiscriminately unwrapped.
- Bumped the articulated mechanics screen version from `1.0.1` to `1.0.2`. The frozen core model remains unchanged at `fallline-rom-1.0.1`.

## Strict RED → GREEN evidence

- **RED:** `node --test tests/mechanics.review-regression.test.mjs` exited **1** after adding the off-grid same-foot regression and before the source fix: **5 tests, 4 passed, 1 failed**. The new test asserted `afterCrossing.valid === false`; the implementation returned `true` (`true !== false`).
- **GREEN focused:** `node --test tests/mechanics.review-regression.test.mjs` exited **0**: **6 tests, 6 passed, 0 failed**.
- **GREEN mechanics:** `node --test tests/mechanics.review-regression.test.mjs tests/mechanics.test.mjs` exited **0**: **19 tests, 19 passed, 0 failed**.
- **GREEN full suite:** `npm test` exited **0**: **86 tests, 86 passed, 0 failed**.

## Files changed

- `src/mechanics/two-link.mjs`
- `tests/mechanics.review-regression.test.mjs`
- `docs/MECHANICS.md`
- `reports/mechanics-touchdown-fix.md`

No UI, chart, accessibility, motion-reference, package/build, core-model, benchmark, or server files were changed.
