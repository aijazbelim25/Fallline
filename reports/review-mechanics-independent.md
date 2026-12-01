# Independent mechanics integration review

Read-only review of the current core, articulated screen, and dispatcher. No source, tests, or docs were changed; this report is the only added project file. No coupled-dynamics, hardware, or safety validation is claimed.

## Prioritized findings

### P1 — Joint velocity derivatives are evaluated at time zero, corrupting inverse-dynamics loads

**Location:** `src/mechanics/two-link.mjs:258–277`, especially line 274; caller at line 305.

`polynomialDerivative(points, at, order)` constructs its Lagrange basis in absolute time coordinates, then returns the coefficient of `x^order`. That is the derivative at `t=0`; the `at` argument is never used. `derivativeAt` does pass the current sample time, but that value is discarded. The second derivative of a three-point quadratic fit is constant, so its result is unaffected; the first derivative is not. Event segmentation can select the correct side of a boundary while still returning the wrong `qd`.

**Reproduction:** A synthetic run with touchdown at `t=0.45` between samples `0.43` and `0.46`, with quadratic joint trajectories on each side, gave:

| sample | expected `qd` (rad/s) | returned `qd` (rad/s) | expected/returned `qdd` (rad/s²) |
|---|---:|---:|---:|
| pre-event, `t=0.43` | `[0.844, -0.128]` | `[0.500, -0.300]` | `[0.8, 0.4]` / `[0.8, 0.4]` |
| post-event, `t=0.46` | `[-0.186, 0.390]` | `[-0.830, 0.850]` | `[1.4, -1.0]` / `[1.4, -1.0]` |

The selected stencils stay on their respective sides; the evaluation point is the error.

The current real runs show the same effect. At default-run `t=0.355`, returned `qd=[22.865,-18.099]` versus independently recomputed local finite-difference `qd=[1.263,-2.225]` rad/s. For the gear-15 repaired run at `t=0.315`, returned `[22.192,-13.262]` versus `[2.684,-3.307]` rad/s. Core-equation CoM acceleration at the first point was `3.06628 m/s²`; the audit returned `3.06636 m/s²`, so this probe isolates the joint-velocity derivative.

That error materially changes speed-dependent availability and Coriolis loads. The current API reports articulated peak utilization `250.779` for the default run and `25.166` for the gear-15 run. Replaying the same sampled traces with the derivative evaluated at each sample (same segmentation, IK, `inverseDynamics`, and synthetic motor envelope) gives peaks `1.37483` and `1.37530`, respectively, with 22 and 23 joint-sample envelope violations. This independent replay is diagnostic, not a replacement source result. It still exceeds the declared synthetic envelope, but the current peak values and violation counts are not trustworthy until the derivative is corrected.

### P2 — IK angle wrapping makes joint-limit screening branch-inconsistent

**Locations:** `src/mechanics/two-link.mjs:119–120`, `431`, and `437–441`.

IK subtracts two `atan2` results without normalizing the resulting `q1`; the audit checks limits on that raw representation, then unwraps for continuity afterward without checking limits again. Equivalent angles around ±π can therefore be marked unavailable on one side and valid on the other, independent of the intended continuous branch.

**Reproduction:** Generate samples using FK with `q=[3.05+0.20*t, 1.0]`, default `q1` limits `[-π,π]`, and audit them. At `t=0`, the returned IK angle is `q1=-3.233185` (equivalent to `+3.05`, which is within the declared limits) and is marked `joint-limit`. Across 21 samples, the first 10 are marked joint-limit and the remaining 11 valid, although the supplied continuous trajectory crosses the upper limit and then exceeds it. This is a near-limit edge case, not observed in the two default core traces.

### P2 — Finite `maxUtilization` drops nonzero torque at zero motor availability

**Locations:** `src/mechanics/two-link.mjs:464–469`, `497–502`.

When speed exceeds no-load speed, a joint can have nonzero required torque and zero available torque; its utilization is set to `null`. The summary then filters out all non-finite utilization values and computes a finite maximum from the remaining joint/sample values. Thus `maxUtilization` can understate the true envelope failure; the separate violation count does flag it.

**Reproduction:** Five smooth samples at `qd=[3,0]` rad/s with declared `gearRatio=12` and `motorNoLoadSpeed=20` rad/s produce joint-1 output speed `36 rad/s`, required torque about `9.52 N·m`, and available torque `0`. The sample reports utilization `[null, ~0.083]`, but the summary reports finite `maxUtilization≈0.091` while all five samples violate the envelope. A finite maximum is not a valid maximum ratio when a nonzero demand has zero capacity.

## Real integration and checks

- `solve(DEFAULT_CONFIG)`: `model-invalid`, `certificate=false`, step plan `0.36 s / 0.65 m`, touchdown `0.43 s`, 253 core samples; `auditRun` evaluated all 253 and compacted output to 101. No singular, unreachable, or unavailable samples in this run.
- `findRepair(DEFAULT_CONFIG,{kind:'gear'})`: found the nearest successful gear change at ratio 15 after 6 candidates (`11, 13, 10, 14, 9, 15`). Repaired run: `captured`, `certificate=true`, 701 core samples; audit evaluated all 701 and compacted output to 101. No singular, unreachable, or unavailable samples.
- Both motor screens inherited the configured values (default gear 12; repaired gear 15; efficiency 0.85, stall torque 2 N·m, no-load speed 220 rad/s, rotor inertia 0.00012 kg·m²). Link dimensions/masses/inertias remained the declared synthetic defaults.
- Actual `createDispatcher` calls for both `solve` and `repair` returned `ok=true` and attached the audits. Captured canonical runs retained their original certificate values and had no `articulated` property added. Direct audits also left the original run JSON unchanged.
- Independent Newton–Euler finite-difference checks of `inverseDynamics` across three moving-base cases matched returned torques within `1.37e-8 N·m`; this supports the tested mass/Coriolis/gravity/base-load sign convention. IK singular and unreachable probes were marked invalid with explicit reasons and counted as unavailable.
- Current verification: `npm test` — 68 passed, 0 failed; `npm run build` — succeeded.

## Limits

The articulated results are an independent prescribed-trajectory screen using synthetic links and a synthetic symmetric motor envelope. No link/joint/contact coupling, swing reaction, impact reset, tracking, commercial actuator, thermal, hardware, or physical safety claim was tested. The derivative defect is the principal blocker to interpreting present articulated torque/utilization numbers.
