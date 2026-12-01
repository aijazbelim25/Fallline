# Final numerical review — mechanics 1.0.2

## Verdict

The reported off-grid touchdown defect is corrected for the exercised same-foot fixture: derivative stencils remain segmented, the continuous IK branch is carried across the boundary, and the resulting `q1 > π` is classified as a joint-limit violation. A distinct next swing foot with a different horizontal coordinate remains on its canonical branch. **One bounded P2 concern remains:** the claimed foot identity is inferred from equality of two horizontal coordinates, not established as limb identity; a concrete fixture with a separate elevated swing foot at the stance foot's x-coordinate is incorrectly unwrapped and marked joint-limit.

This is a sampled, reduced-order/articulated screening review, not hardware validation. No production code or tests were edited, and no commit was made.

## Mechanics findings

- `src/mechanics/two-link.mjs` keeps `buildSegments` event-aware. Its nonuniform derivative stencils stop at segment changes. The regression fixture independently specified quadratic trajectories on either side of the off-grid event; measured derivatives at 0.43 s were `qd=[0.844,-0.128]`, `qdd=[0.8,0.4]`, and at 0.46 s `qd=[-0.186,0.39]`, `qdd=[1.4,-1]`, matching the analytic values.
- Same exchanged-foot fixture: `q1` progresses from `3.136` at 0.43 s to `3.142` at 0.46 s and the latter is invalid with `joint-limit`. This demonstrates detection of the crossing rather than canonical-angle reset.
- Distinct-foot fixture with `stanceFoot != swingFoot`: at 0.46 s `q1=-3.141185307...`, matching standalone canonical IK, and remains valid. This verifies the intended simple distinct-limb case.
- **P2 — positional equality is not reliable identity.** `samePhysicalFootAcrossTouchdown` requires the previous swing, current swing, and current stance x-fields to be finite, but only compares current `swingFoot` with current `stanceFoot`; the previous swing coordinate is not compared. A concrete inline fixture used `q=[3.05+0.2t,1]`, samples `t=0.01+0.03i`, touchdown `0.45`, then a distinct post-event swing foot 1 cm below the FK continuation while assigning `stanceFoot` the same x as that elevated swing foot. At 0.46 s, standalone canonical IK for the observed pose gives `q1=-3.1197540089`; `auditRun` instead unwraps to `q1=3.1634312983` and reports `joint-limit`. The z-coordinate shows this is not the exchanged grounded foot, despite equal x. This is a false positive in branch/limit classification for coincident horizontal coordinates. Prefer explicit foot/limb identity in the input contract, or otherwise avoid treating scalar-coordinate equality alone as identity. The existing regression only tests a distinct limb whose x differs.

## Reduced-order / release probe

`src/core/model.mjs` remains `MODEL_VERSION = 'fallline-rom-1.0.1'`. The probe independently reproduced the separation between the reduced-order certificate and the articulated diagnostic:

- baseline: certificate `false`, articulated peak utilization `1.3748341494`;
- gear repair: certificate `true`, articulated peak `1.3752965747`;
- latency repair: certificate `true`, articulated peak `1.3816862933`.

Thus the core certificate is retained as a reduced-order result; the articulated peaks above 1 remain a separate diagnostic rather than silently overturning it. The probe reports finite-grid and synthetic prescribed-trajectory limitations; it does not establish coupled contact or hardware feasibility.

## Commands and verification

- `node --test tests/mechanics.review-regression.test.mjs tests/mechanics.test.mjs` — 19/19 passed.
- `npm test` — 86 passed, 0 failed, 1 skipped (87 tests total; platform could not create a symlink for one server test).
- `node scripts/verify_numerics.mjs` — pass, 17/17 checks; confirmed `fallline-rom-1.0.1`, baseline no certificate, both repairs certified, and articulated screen version 1.0.2.
- Inline `node --input-type=module -e` fixture harness — confirmed same-foot crossing detection, distinct-foot canonical branch, exact segmented derivatives, and the positional-identity counterexample above.

The release probe writes `reports/model-verification.json`; that file existed before the probe and its pre-run results matched the regenerated report (same model version, checks, run classifications, peaks, and source hashes). No other report was intentionally edited.

## Limits

The checks cover the specified analytic samples and a concrete counterexample, not all trajectory conventions or limb representations. The working directory has no commits and reports all project files as untracked, so no repository baseline diff was available. The release probe's generated artifact and sample-based method do not substitute for browser acceptance, coupled articulated/contact validation, or physical/hardware testing.
