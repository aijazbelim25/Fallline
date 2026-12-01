# Mechanics review fixes

## Changes

- Corrected nonuniform polynomial differentiation to evaluate derivatives about the requested sample time. This fixes `qd` while preserving the existing event-aware stencil selection and constant quadratic `qdd` behavior.
- Canonicalized standalone IK `q1` to `[-π, π]`. `auditRun` now unwraps the selected branch within each segment before screening joint limits, so the `q1 = 3.05 + 0.20 t` fixture remains valid through `t = 0.45` and is marked `joint-limit` after crossing `π`.
- Added per-sample `unboundedUtilizationJoints`, and summary keys `maxUtilizationStatus`, `maxUtilizationReason`, and `unboundedUtilizationCount`. When any evaluated joint has nonzero demand with zero capacity, `maxUtilization` is JSON-safe `null` and status is `unbounded`; finite ratios can no longer mask the unbounded demand/capacity ratio. No finite ratio is reported when no utilization values are available.
- Bumped the articulated-screen model version from `1.0.0` to `1.0.1` and documented the added output fields and angle/derivative behavior in `docs/MECHANICS.md`.

## Test-first evidence and verification

- `node --test tests/mechanics.review-regression.test.mjs` — RED for the off-grid touchdown fixture: 1 failed; actual pre-event `qd[0] = 0.5` vs expected `0.844`.
- Same command after adding the independent quadratic audit regression — RED: 2 failed; the above mismatch and actual `qd[0] = 0.6` vs expected `0.785` at `t = 0.37`.
- Same command after adding IK regressions — RED: 2 passed, 2 failed; standalone IK returned `q1 = -3.2331853071795864` instead of `3.05`, and the pre-crossing audit sample was incorrectly invalid.
- Same command after adding zero-capacity regression — RED: 4 passed, 1 failed; the zero-availability/nonzero-demand sample had no explicit unbounded-joint metadata.
- `node --test tests/mechanics.review-regression.test.mjs` after fixes — 5 passed, 0 failed.
- `node --test tests/mechanics.test.mjs tests/mechanics.review-regression.test.mjs` — 18 passed, 0 failed.
- `npm test` — 76 passed, 0 failed.

## Real-run metrics and limits

A real `solve(DEFAULT_CONFIG)` / gear-repair / `auditRun` metrics command was attempted to check the current baseline and gear-15 repair and compare canonical-run JSON before and after audit. The tool blocked it on a five-minute timeout before execution; no corrected real baseline or gear-15 audit values are available here, and none are claimed. The earlier independent-review utilization figures are pre-fix and should not be treated as corrected results. The full test suite did pass its dispatcher regression that checks attaching an independent screen does not mutate the canonical run.

This remains an independent prescribed-trajectory screen using synthetic links and a synthetic motor envelope. No coupled dynamics, contact feasibility, impact, tracking, hardware, or physical-safety claim is made.
