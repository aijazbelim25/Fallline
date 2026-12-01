# FALLLINE core physics/planning review

**Scope:** read-only review of `docs/CONTRACT.md`, `docs/MODEL.md`, `src/core/model.mjs`, and `tests/core*.test.mjs`; focused real-export experiments. No production or test files changed. Scratch harnesses are under `F:/hermes/cache/scratch/fallline-review-core/`.

## Prioritized findings

### P1 — Guard-limited capacity probing can suppress an actually feasible grid plan

**Files/lines:** `src/core/model.mjs:179-186` probes only 63 fractions of a guard-limited theoretical capacity; `:274-285` uses the resulting per-duration frontier capacity as a hard gate before checking actual grid positions/impulse. In particular, `:276` skips a duration when `abs(impulse) > point.capacity` without testing the requested impulse against `candidateMargins`.

**Reproduction:**

```sh
node F:/hermes/cache/scratch/fallline-review-core/review-core-frontier-probe-20261201.mjs
```

The bounded sweep found a concrete fixed-policy case on a single-position grid:

- Config: default fields except `policy:'fixed'`, `maxStep:0.005`, `footHalf:0.002`, `ankleTorque:0.31392`, `terminalMargin:0.0005`, `friction:3`, `legLength:sqrt(0.72^2+0.00275^2)`, and `impulse:0.1742680400813072` N·s. Fixed policy uses `duration=0.4`; the only position is `0.005` m.
- `searchEnvelope` row at 0.4 s reports capacity `0.1734355494439761` N·s (60/64 of the analytic capture-boundary capacity `0.18499791940690785`).
- Independent evaluation of the requested grid candidate at `(0.4 s, 0.005 m)` gives friction margin `2.99689317145`, reach margin `+1.8127006e-6` m, and capture margin `+0.000485103853` m. Its production actuator utilization is `0.00529242743` (well below 1).
- Nevertheless `solve` returns `status:'no-certificate'`, `certificate:false`, and `search.planCandidates:0`; the requested impulse is discarded by the capacity prefilter before the actual candidate check.

This is not a global-optimality complaint: the missed point is on the declared fixed-policy time/position grid and passes the declared guard and actuator checks. The finite guard probe is useful as a reported estimate, but should not be a hard feasibility prefilter for the requested impulse. Recheck actual candidate margins for grid candidates before declaring no certificate, or use a conservative upper bound for candidate enumeration and keep the probe as metadata.

### P1 — `firstGuardRoot` misses a pre-switch guard crossing at the delay boundary

**File/lines:** `src/core/model.mjs:344-389`, especially `:349-370`. At a sample interval ending exactly at latency, `rolloutState(..., t1)` uses the post-latency CoP, so a violation under the pre-latency CoP can be hidden if the CoP switch restores the margin. The interval check does not evaluate the left-limit state at that event.

**Reproduction:**

```sh
node F:/hermes/cache/scratch/fallline-review-core/review-core-adversarial-20261201.mjs
```

Fixture `{...DEFAULT_CONFIG, impulse:28, friction:0.08}`:

- The pre-delay CoP is 0; independent bisection of `x(t)=friction*height` gives the first friction boundary at `t=0.06519741934904359` s.
- Production reports `terminalTime=0.14216499360339666` s instead.
- At the exact `0.07` s delay sample, production has already switched CoP to `0.0700815494` m and reports a positive friction margin `+0.0686836987`, masking the pre-switch excursion. The later event is a different crossing.

That violates the first-validity-crossing/stop contract and can leave an invalid interval absent from the reported terminal boundary. Check both one-sided states at every controller/contact event; refine a left-limit crossing before applying the new phase.

### P2 — A valid short horizon can return “captured” before its touchdown exists in the replay

**File/lines:** `src/core/model.mjs:433-459`. `touchdown` is inserted into the time set (`:434`) but removed if it exceeds `horizon` (`:435`); the plan/certificate is still evaluated at the future touchdown (`:456-459`).

**Reproduction:**

```sh
node --input-type=module -e 'import {DEFAULT_CONFIG,solve} from "./src/core/model.mjs"; const r=solve({...DEFAULT_CONFIG,impulse:18,horizon:0.2}); console.log(JSON.stringify({status:r.status,certificate:r.certificate,horizon:r.config.horizon,terminalTime:r.terminalTime,touchdown:r.plan.touchdown,touchdownSample:r.samples.some(s=>s.t===r.plan.touchdown),touchdownEvent:r.events.some(e=>e.type==="touchdown")}));'
```

Observed: `status:'captured'`, `certificate:true`, `terminalTime:0.2`, planned touchdown `0.31`, and neither a touchdown sample nor event. This config passes current validation (`horizon=0.2 > latency=0.07`). The analytical plan may be feasible, but the run claims capture while its replay ends 110 ms before the event. Require enough horizon, extend the replay through touchdown, or represent the result as pending/not-yet-replayed; keep `terminalTime`, status, and event ledger consistent.

## Checks with no material issue found in exercised fixtures

- **Exact dynamics:** independent RK4 with 20,000 substeps versus exported `flow(0.1,0.2,0.02,0.3,sqrt(9.81/0.8))`: `x` error `1.47e-15`, `v` error `2.11e-15`. This agrees with the analytic fixed-CoP transition.
- **Sign symmetry:** real `solve` runs at impulses `+18/-18` N·s both certify; duration/touchdown/utilization match, positions mirror (`±0.315` m), and maximum sample-wise `x`, `v`, CoP sums and friction/reach differences were exactly zero in JS arithmetic.
- **Delay/touchdown continuity:** for the `+18` N·s step, delay state versus exact latency sample had `dx=dv=0`. At touchdown, CoP equals `xi` exactly; comparing to the pre-touchdown analytic state 1 ns earlier gave `dx=7.12e-10` m and `dv=1.57e-9` m/s.
- **Actuator sampling:** real gear repair (ratio 15) returned 401-sample utilization `0.9969939513`; independent `swingAt` sampling at 20,001 points found `0.9970132452`. Latency repair (55 ms) was `0.9931480626` versus `0.9931585040`. Both remain below 1 in these cases. This only checks those fixtures; finite samples are not a continuous-time proof, consistent with `docs/MODEL.md:42`.
- **Smaller-step enumeration / nonmonotonic gear:** default envelope best was `(0.36 s, 0.65 m, 21.9727 N·s)`, while the actual `18` N·s solve selected the smaller `0.315 m` step at `0.24 s` and certified it. Thus retaining one envelope winner per duration did not itself block this smaller point; the guard-probe hard gate above remains a counterexample to completeness. An independent gear sweep showed best tested capacity `24.4515 N·s` at ratio 22 but `23.0609 N·s` at ratio 24, confirming nonmonotonic gear behavior; the integer repair family is enumerated rather than assumed monotonic.
- **Cache:** mutated the first `searchEnvelope` result, then repeated the same call. The cache returned a fresh object with the original best point and all six frontier entries intact.
- **Finite-grid/no-plan semantics:** default baseline run is a failed best-plan replay (`model-invalid`, no certificate, capacity `21.9727` N·s versus 23.2 N·s input); an ankle-only 23.2 N·s run returns `plan.kind:'none'` and a no-certificate event. These are model/policy/grid outcomes, not all-controller claims. The guard-probe counterexample shows that the grid result can still be overly pessimistic.
- **Workload bounds:** `validateConfig({dt:0.0001,horizon:30})` throws `RangeError: simulation workload exceeds limit`; `searchEnvelope(DEFAULT_CONFIG,{timeStep:0.001,positionStep:0.001,actuatorSamples:2001})` throws `RangeError: planning workload exceeds limit`. The bounds exercised are per solve/search; `findRepair` reruns `solve` across its finite candidate family, so aggregate repair cost scales with attempt count.
- **Real repair outputs:** `findRepair(DEFAULT_CONFIG,{kind:'gear'})` succeeded at ratio 15 after testing 11, 13, 10, 14, 9; latency repair succeeded at 55 ms after 65 and 60 ms failed. Both returned evaluator runs with `status:'captured'` and `certificate:true`. These do not erase the separate no-certificate prefilter defect.

## Test output

Command:

```sh
node --test tests/core*.test.mjs
```

Observed: 16 tests, 16 pass, 0 fail (4.29 s). This was a focused core run, not a re-run of the full suite/build; the parent context reported the full 68/68 and build separately.

## Files

- Production/tests/config/README: unchanged.
- Created scratch harnesses only under `F:/hermes/cache/scratch/fallline-review-core/`.
- This review: `reports/review-core-20261201.md`.
