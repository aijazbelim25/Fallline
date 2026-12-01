# FALLLINE reduced-order recovery model

This document describes the implementation in `src/core/model.mjs`. The current exported model version is `fallline-rom-1.0.1`. It is an exact-flow, sagittal constant-height LIPM with one delayed one-step controller and a separate equivalent-joint swing sizing screen. It is not a full biped/contact simulation, an articulated inverse-dynamics result, a physical-fall model, or hardware-safety evidence.

## State, support, and exact flow

The state is horizontal CoM position `x` [m] and velocity `v` [m/s], with constant height `h` [m], lumped mass `m` [kg], and `ω = sqrt(9.81 / h)` [rad/s]. The world horizontal CoP `u` [m] is held constant over each exact-flow interval:

```text
ẋ = v
v̇ = ω² (x - u)

x(t+Δ) = u + (x-u) cosh(ωΔ) + (v/ω) sinh(ωΔ)
v(t+Δ) = ω(x-u) sinh(ωΔ) + v cosh(ωΔ)
ξ = x + v/ω
```

A signed impulse `J` [N·s] at `t=0` changes velocity once by `J/m`; it does not change position. `flow` is analytic, compositional, and rejects non-finite inputs or outputs. It does not numerically step the state.

The admissible CoP half-width relative to the stance-foot reference `p` is `b = min(footHalf, ankleTorque/(m·9.81))`. The stance CoP is zero during the configured sensing/reaction latency. The search controller then uses the signed maximum-braking CoP through swing. A small disturbance can instead be captured after the latency by holding a stationary CoP at the current `ξ`, when that point is inside the configured interior margin and contact guards pass. Zero impulse remains upright without stepping. `fixed` restricts step timing to 0.4 s; `ankle` does not search for a step.

The one-dimensional friction screen is `μ - |x-u|/h >= 0`. The declared horizontal reach is `sqrt(legLength²-h²)`, and the CoM-to-stance-foot distance must not exceed it. Both checks use analytic position extrema between controller/contact events in planning and in the replay guard scan.

## Swing and actuator screen

The commanded foot follows `q=(stepPosition/swingRadius)·(10r³-15r⁴+6r⁵)`, with `r=t/duration`. Its first and second time derivatives use the analytic quintic derivatives. The equivalent joint demand and available torque are:

```text
Ieff = swingInertia + gearRatio²·rotorInertia
τreq = Ieff·q̈ + swingDamping·q̇ + swingGravity·sin(q)
τavail = efficiency·gearRatio·motorStall
          · max(0, 1 - gearRatio·|q̇|/motorNoLoad)
utilization = |τreq|/τavail
```

This is a symmetric conservative motoring/braking sizing envelope with synthetic motor data. It omits thermal behavior, gearbox losses beyond scalar efficiency, backlash, bandwidth, foot collision, swing reaction on CoM, and articulated joint loads. It is not a four-quadrant drive model. `motorAvailable` and `swingAt` are exported so tests and callers can independently inspect the screen.

## Bounded planning and certificates

`searchEnvelope(config, options)` evaluates duration `[0.12, 0.65]` s and positive footholds `[0.005, maxStep]` m. Defaults are 5 ms, 5 mm, and 81 actuator samples. The exact 0.65 s duration and `maxStep` are included even when not grid-cell multiples. It returns the per-duration feasible envelope, best tested point, grid sizes/counts, and sampling metadata. The result cache is keyed by model version, every normalized config field, and the complete grid options; it is bounded.

The capture boundary for a positive push is evaluated analytically. Candidate rollouts also check friction and reach through delay, swing, and capture. If the analytic capture boundary fails a contact/reach guard, the implementation probes 65 impulse levels (64 equal intervals) instead of assuming that contact/reach feasibility is monotone. Such a guard-limited point is therefore only the best tested feasible sample, not a continuous maximum. This envelope capacity estimate is not a hard feasibility cutoff in `solve`: the solver checks the requested impulse against the actual friction/reach and actuator conditions for every declared time/position grid candidate (the `fixed` policy checks only 0.4 s). The actuator uses at least 81 samples in public envelope searches; `solve` uses 401 samples for planning and plan verification. The tests independently recompute a selected plan with 2,001 actuator samples. These sampled checks are not a formal proof over continuous actuator trajectories or off-grid plans.

A returned `captured` certificate means a stationary capture CoP satisfies the terminal interior margin, the selected swing passes the actuator screen, and the declared friction/reach guards remain valid. It is model- and one-step-policy-specific, not a safety or all-controller guarantee. For a certified step, `plan.capacity` reports the requested impulse demonstrated feasible at the chosen grid point; it is a verified lower bound, not the grid's maximum. If a plan is not found, `solve` replays the best-capacity valid grid plan as an explicitly failed capture attempt where available. Its actual post-touchdown CoP is clipped to the support interval; it does not continue using an unavailable ideal CoP. A missed capture is not labeled a physical fall.

## Replay and events

`solve` creates deterministic IDs from the model version and the full normalized configuration. Physics samples include exact latency and touchdown times in addition to the configured output grid. At support exchange, `x` and `v` are continuous; the quintic swing arrives with zero endpoint velocity and acceleration. After a successful exchange, CoP is set to `ξ` if admissible; a failed capture uses the clipped attainable CoP.

The rollout stops at the first friction or reach validity crossing. It refines the crossing by bisection inside the sample interval and checks each side of controller/contact events using the phase active on that side. The final physically valid sample sits on the boundary. A `model-invalid` guard event is a reduced-model validity boundary, never a simulated collapse. A failed terminal capture can be recorded before a later guard event. `settled` is separately reported only after the velocity and CoM-to-CoP thresholds hold for a 0.2 s sampled dwell. Horizon is honored as requested: if the planned step touchdown is later than the replay terminal time, `certificate` is false and status is `no-certificate` (or `model-invalid` if a guard stopped replay); the run contains no touchdown sample/event and emits a no-certificate event saying the touchdown was not replayed. The plan's touchdown time and capture margin are predicted endpoint data, not evidence that the replay reached capture. `sampleRun(run,time)` returns the last recorded sample at or before the clamped requested time.

Every sample's numeric values are finite. Available but inapplicable actuator fields are zero; any unsupported future quantity should be represented as `null`, not a fabricated measurement. Sample `fx/fz` are the declared LIPM contact-force components. The motor fields describe the equivalent swing screen, not a real motor current or joint torque measurement.

## API and validation

The core exports `MODEL_VERSION`, frozen flat `DEFAULT_CONFIG`, `validateConfig`, `flow`, `motorAvailable`, `swingAt`, `searchEnvelope`, `solve`, `findRepair`, and `sampleRun`. `validateConfig` returns a complete flat JSON-safe config or throws `TypeError`/`RangeError`; it rejects unknown keys, nonfinite numbers, out-of-range values, invalid policies, and simulation workloads above 100,000 output intervals. Search parameters and the combined actuator/planning workload are also bounded.

`findRepair(config,{kind:'gear'|'latency'})` evaluates the finite family in deterministic cost order and calls `solve` on every candidate until a verified certificate is found. Gear candidates are integer ratios 4–48, ordered by absolute change then ratio. Latency candidates reduce delay in 5 ms steps and include zero. The result contains the tested attempts, domain, cost/resolution, changed fields, and the actual verified run. It makes no continuous/global optimum claim. If no candidate passes, `config` and `run` are `null`.

## Known limitations

- Constant height, massless supporting leg, constant centroidal angular momentum, ideal fixed ground, and no impact reset.
- No true articulated linkage, inverse dynamics, controller bandwidth, sensor uncertainty, foot collision, multi-step gait, physical fall, thermal or structural model.
- One signed impulse at time zero; there is no force waveform or ongoing disturbance API.
- Finite time/position search, finite actuator samples, and finite contact-guard impulse probing; report grid and probe resolution with every result.
- A no-certificate/model-invalid result is specific to the declared model, policy, and finite search; it is not proof that all controllers or a real robot fail.

## Verification

From the repository root run:

```sh
node --test tests/core*.test.mjs
```

The core tests cover the independent fixed-CoP flow fixture, exact-flow composition, zero and signed inputs, finite validation/workloads, motor speed-envelope fixtures, quintic endpoints, non-cell grid edges, search metadata, deterministic IDs, the 23.2 N·s baseline failed replay and root-refined guard, delayed ankle capture, touchdown continuity, 2,001-point actuator recheck, and evaluator-run integer gear and latency repairs. The exact observed command output and representative results are archived in `reports/core-development.json`.
