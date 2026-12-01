# Independent two-link mechanics screen

## Scope

`src/mechanics/two-link.mjs` exports the contract API:

```js
inverseKinematics(x, z, params)
forwardKinematics(q, params)
inverseDynamics(q, qd, qdd, params, baseAcceleration = { x: 0, z: 0 })
auditRun(run, options = {})
```

This is an independent, prescribed-trajectory load screen for a planar 2R leg. The articulated screen model version is `1.0.3`. It does **not** change or certify the reduced-order run, solve a coupled full-body/contact system, establish joint tracking, or validate hardware. Its reported comparison is a model-disagreement diagnostic, not validation of the constant-height plant.

Angles are radians; lengths metres; masses kilograms; inertias kg m²; speeds rad/s; torques N m; gravity m/s². The x-z plane has +x horizontal, +z upward, and gravity acts in -z. `q1` is measured from +x; `q2` is relative to link 1. The IK `kneeBranch` is `'positive'` or `'negative'` and remains a fixed branch across the sampled path.

## Declared synthetic default leg and actuator

These defaults are explicit synthetic scenario assumptions, not a commercial robot design or actuator specification:

| Quantity | Default |
|---|---:|
| Thigh/shank length | 0.47 / 0.47 m |
| Thigh/shank mass | 1.8 / 1.2 kg |
| Link CoM offset from proximal joint | 0.235 / 0.235 m |
| Link inertia about its CoM | `m*l²/12` for each uniform-link proxy |
| Gravity / nominal hip height | 9.81 m/s² / 0.72 m |
| Knee branch | positive |
| Reflected motor ratio / efficiency | 12 / 0.85 |
| Synthetic motor stall torque / no-load speed | 2 N m / 220 rad/s |
| Synthetic rotor inertia, per joint | 0.00012 kg m² |
| Singularity threshold | `abs(sin(q2)) < 0.001` |

Pass a partial `params` object to override declared defaults. Parameters include `l1`, `l2`, `m1`, `m2`, `com1`, `com2`, `I1`, `I2`, `gravity`, `hipHeight`, `kneeBranch`, `q1Min`, `q1Max`, `q2Min`, `q2Max`, `singularityThreshold`, `gearRatio`, `gearEfficiency`, `motorStallTorque`, `motorNoLoadSpeed`, `rotorInertia`, and `includeMotorInertia`. Length/mass/inertia/motor limits must be positive; gravity may be zero for analytic tests. IK throws on materially unreachable geometry; it does not clamp targets. `forwardKinematics` returns `{x,z}`; IK returns `[q1,q2]`.

## Inverse dynamics

For link CoM Jacobians `J_i`, the planar mass matrix includes each link's translational and rotational kinetic energy. Optional motor rotor inertia adds `N² J_rotor` to each joint's diagonal. The implementation evaluates

```text
τ = M(q) qdd + C(q,qd) + G(q) + J_base(q)ᵀ m_link a_base
```

where the base term is the sum of the link Jacobian-transposed inertial loads for the two declared link masses. `C` is the standard two-link Coriolis/centrifugal vector; `G` is the gravity potential gradient for +z-up coordinates. The returned object exposes `tau`, `massMatrix`, `coriolis`, `gravity`, and `base` for inspection. The base acceleration is the acceleration of the hip/base anchor in world coordinates; it is not a contact wrench or a full-body inertial coupling.

The torque-speed envelope is a declared symmetric motoring screen:

```text
τ_available = efficiency * N * τ_stall * max(0, 1 - N*abs(qd)/motorNoLoadSpeed)
```

Rotor inertia is reflected into the joint mass matrix. This is not a four-quadrant drive model and carries no thermal, current-control, backlash, gearbox, fatigue, or continuous-duty claim.

## `auditRun(run, options={})`

The audit consumes real sampled run values, especially `x`, `swingFoot`, and `swingHeight`; it does not synthesize a replacement foot path. It recognizes `com`/`foot` coordinate objects as alternatives. Since the reduced-order trace has no independent hip pose, it uses the CoM trajectory as a **declared hip/base-anchor proxy**. The sampled foot path is prescribed into IK and inverse dynamics; the computed loads do not feed back into `run`.

Core `gearRatio`, `efficiency`, `motorStall`, `motorNoLoad`, `rotorInertia`, and `height` are inherited when present. `options.params` then overrides the inherited values. Synthetic link geometry and mass distribution remain independent unless explicitly overridden.

Every original run sample is screened before output compaction. Derivatives use nonuniform local polynomial stencils (up to three points), unwrap joint angles along each continuous branch, and split at touchdown/stance phase changes or recorded touchdown events; no stencil smooths or crosses touchdown. Stencils are evaluated at the requested sample time. IK returns a canonical `q1` in `[-π, π]`; `auditRun` keeps derivative segmentation independent from IK branch continuity. At a touchdown boundary it carries the prior branch only under the core's exchanged-grounded-foot convention: the preceding and current samples must supply finite scalar swing-foot x values (`swingFoot`/`swingX`/`stepPosition`), the current scalar swing x must match finite `stanceFoot`, and the current resolved observed foot must match `(stanceFoot, 0)`. All coordinate comparisons use a `1e-9` m tolerance. The resolved foot uses the same coordinate precedence as IK, including `foot` objects over scalar aliases; matching scalar fields cannot override an elevated or horizontally different observed foot. Otherwise the new segment starts on canonical IK. Joint limits are then applied to the selected angle branch, so a same-foot crossing between samples remains a declared violation. One-sided event-boundary derivatives are used when supported by enough samples. If geometry, a derivative, or base acceleration is unavailable (for example near a singularity or with too few samples), that sample is explicitly marked unavailable rather than assigning a hidden zero load. Unreachable, joint-limit, singular, and event/base-acceleration unavailability reasons are preserved in the sample.

This is a convention-based continuity inference, **not proof of physical limb identity**. The core supplies a scalar stance x with stance height fixed at world ground zero, not persistent limb IDs or general terrain/contact geometry. The preceding swing x is required as source-convention evidence, not equated with the later contact x: the foot can move between off-grid samples. Distinct feet coincident at the same grounded point cannot be distinguished by this payload; sparse samples also cannot determine arbitrary hidden joint revolutions. An elevated next swing foot sharing only the stance x must not inherit the prior branch. No core payload, contact model, or hardware-identity claim is added.

The output has the contract fields `{model, assumptions, limits, summary, samples}`. `summary` aggregates over all evaluated run samples; `samples` is compacted to no more than 101 entries by default (the maximum is capped at 101). Each emitted row includes its original `sourceSampleIndex`. Peak motor utilization and contact-load proxy quantities are screened independently of display compaction.

`summary.maxUtilization` is finite only when every demand has a finite utilization. The added `maxUtilizationStatus` is `finite`, `unbounded`, or `unavailable`; `maxUtilization` is JSON `null` for the latter two states. `unboundedUtilizationCount` counts joint/sample pairs with nonzero torque demand and zero available torque, and `maxUtilizationReason` explains the unbounded or unavailable state (otherwise `null`). Each sample's `unboundedUtilizationJoints` lists zero-based joint indices for those pairs; the corresponding `utilization` entries remain `null`. This keeps a finite maximum from masking an infinite demand-to-capacity ratio.

The model-disagreement summary compares the equivalent one-DOF core `motorUtilization` with the peak 2R utilization when both exist. Both use the same numerical motor-envelope parameters when inherited or explicitly matched, but their swing trajectories and dynamic models differ. A pass/fail-side disagreement is a **prescribed-trajectory load-screen disagreement only**; it is not proof of coupled rigid-body contact feasibility or a physical outcome. It never silently changes the core certificate.

### Optional stance load-only proxy

Set `options.evaluateStance = true` and provide `options.stanceParams` to compute a limited supporting-leg proxy when the run contains actual `fx`, `fz`, CoP (`cop`/`contactX`/`u`), and a declared hip/ankle geometry. The proxy uses the supplied contact load and the massless-link moment expressions about ankle and knee; it reports raw demands and margins only when corresponding limits were explicitly supplied. It does not allocate loads between two legs or add massive-link stance dynamics, and does not certify stance-joint feasibility. By default stance screening is off; absent data/geometry is reported rather than fabricated.

## Verification

`tests/mechanics.test.mjs` covers the independent model and existing mechanics behavior. `tests/mechanics.review-regression.test.mjs` additionally locks nonzero-time polynomial derivatives on both sides of off-grid touchdown, independently specified quadratic `qd`/`qdd`, canonical IK round-tripping and post-unwrapping joint-limit screening, continuous branch preservation across an off-grid touchdown for the same exchanged foot, refusal to unwrap a distinct swing limb (including an elevated foot with the same stance x and contradictory `foot`-object coordinates), and explicit unbounded utilization metadata for zero-capacity nonzero demand. The same-foot fixture preserves its independently specified `q(t) = [3.05 + 0.2t, 1]` while moving its base so the foot reaches ground zero and remains fixed after contact; this corrects the earlier fixture's elevated post-contact foot without removing its true `q1 > π` crossing. Tests use synthetic analytic fixtures only; the full project core may supply real runs to `auditRun` when integrated.

This is Level-B-style trajectory sizing evidence only. Full articulated/contact validation, swing reaction on the CoM, touchdown impacts, actuator tracking, and physical/hardware feasibility remain out of scope.
