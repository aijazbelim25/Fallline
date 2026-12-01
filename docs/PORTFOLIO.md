# Presenting FALLLINE

## Project description

FALLLINE is an inspectable biped push-recovery lab. The application combines an exact-flow sagittal reduced-order model, finite-foot support, reaction latency, a one-step controller family, and speed-dependent equivalent-actuator screening with deterministic replay and finite design interventions. The browser folio keeps the schematic specimen, reported constraints, event time, sample table, and A/B comparison together. It is a simulation portfolio project, not a hardware demonstration.

The numerical core is `fallline-rom-1.0.1`. The independent prescribed-trajectory two-link articulated screen is corrected to version `1.0.3`; it does not mutate or certify the reduced-order run. Its continuity inference uses the source's grounded-foot convention, not persistent physical limb identity; distinct feet coincident at the same grounded point remain indistinguishable. Capture-point theory and reduced-order recovery models are established prior art. The implementation contribution is the inspectable evaluation workflow, not a new recovery theory.

## Resume bullets

Use the bullets that match work you can explain. Keep model outcomes separate from physical claims.

- Built a local ESM/Three.js recovery folio with a generated 2D fallback, shared-time A/B replay, an integrated recorded-sample SVG chart, and JSON/CSV exports.
- Implemented finite evaluator-verified gear and latency repair searches that preserve impulse and return actual candidate runs and search metadata, without claiming global optimality.
- Evaluated a deterministic synthetic campaign with 210 matched cases, 630 retained policy rows and 6 separate edge probes, retaining uncertified outcomes rather than presenting physical success rates.
- Corrected touchdown branch continuity and grounded-contact inference in the independent articulated diagnostic `1.0.3`, preserving the frozen `fallline-rom-1.0.1` core.

Supporting evidence: `src/ui/app.mjs`, [TRACE_COMPONENT.md](TRACE_COMPONENT.md), `reports/model-verification.json`, `reports/benchmark.json`, and [the mechanics foot/contact fix report](../reports/mechanics-foot-identity-fix.md). The latter records 22/22 focused tests and 91/91 full-suite tests for its source snapshot; those are not final rebuilt-browser results. The rendered body remains a schematic reconstruction, not measured articulated motion.

Optional separate-study bullet, only when its boundary is stated:

- Reproduced an ankle-only offline study with 2,272 boundary labels and 1,024 prediction rows, retained its unseen pulse-family failure, and kept the learner out of the stepping application as an authority.

The optional study is a different plant and a negative extrapolation result. Do not turn it into an “AI improved robot recovery” claim.

## A three-minute demonstration

### 0:00–0:40 — Establish the experiment

Open the challenge case. Identify the `+23.2 N·s` impulse, core version `fallline-rom-1.0.1`, and recorded run. Explain that the model state is center of mass and support; the rendered body is a schematic reconstruction. A `model-invalid` guard stop is a reduced-model validity boundary, not a simulated physical fall.

### 0:40–1:15 — Inspect one event

Select an event and seek nearby recorded samples, including with the integrated chart's arrow/Home/End controls. Hover previews without changing replay time. Relate root position, CoP/support, and the displayed margin to the timestamp. Friction margin is dimensionless; reach and capture margins are metres; the equivalent motor channel applies during swing only.

### 1:15–2:00 — Test a design intervention

Run the gear or latency search from baseline A. Read the finite candidate count and changed field, then compare returned B with A at the shared replay time. The search returns a verified result in a declared candidate family; it does not establish a global optimum or hardware feasibility.

### 2:00–2:30 — Show inspectability

Choose B as the active export target and download its JSON. Connect its run ID, configuration, events, and samples to the visible comparison. Identify the independent articulated screen as `1.0.3`; its prescribed synthetic trajectory does not rewrite the reduced-order certificate.

### 2:30–3:00 — State the limits

Use only evidence whose source/build provenance is stated. The rebuilt browser/motion/accessibility checks and captioned demo are recorded in `reports/redesign-release-readiness.md`; consult the separate `artifacts/` receipts for ZIP-specific startup and source-rebuild verification. Keep older browser reports and injected-source-CSS checks labeled as historical snapshots; the inspected `local-integrated-motion-green` report still has 3 failures and is not a pass. State the finite-grid, finite-actuator-sampling, reduced-order, schematic-scene, and no-hardware boundaries; name the next experiment without promising deployment.

## Interview questions to be ready for

**Why exact transitions?**

The chosen constant-CoP linear model has a closed-form state transition. That removes one integration approximation for each held-control interval; it does not make sampled planning, actuator screening or the underlying physical assumptions exact.

**Why not declare the challenge impossible?**

The application searches a declared finite controller/grid family. An unsuccessful search cannot establish impossibility under every controller, multiple steps or a more complete model.

**What does a certificate establish?**

Read its precise definition in `MODEL.md`: it concerns the declared reduced-order model, constraints, terminal condition, horizon and sampled actuator screen. It does not establish rigid-contact stability or physical safety.

**Why can a mechanical audit disagree with the recovery certificate?**

The two-link screen prescribes a trajectory using synthetic articulated assumptions. It estimates joint loads independently rather than coupling them back into the CoM/contact dynamics. Disagreement is a fidelity warning, not a proof that either model represents a particular physical robot.

**What did independent review contribute?**

It found concrete counterexamples that ordinary passing tests missed: a capacity estimate hiding an otherwise feasible grid point, a guard crossing masked by a control switch, a certificate preceding replayed touchdown, and three articulated-screen numerical/reporting defects. The fix reports and regressions are the evidence; the earlier green suite alone was not sufficient.

**Why is learning separate?**

The ankle-only experiment exposed a useful same-family fit but catastrophic structural extrapolation. Learned candidate ordering reduced verification calls in its exploratory study while finding fewer minimum-grid-cost repairs. That did not justify replacing cheap exact evaluation in the application.

## Claim checklist

Before submitting a resume, presentation or public repository:

- Name the numerical core as `fallline-rom-1.0.1` and the independent articulated screen as `1.0.3`; do not describe grounded-contact inference as proof of physical limb identity.
- Describe campaign certificates, capacities, and `model-invalid` rows as synthetic model/grid outcomes, not physical success, failure, or performance rates.
- Call repair outputs nearest successes in finite candidate orders, not global mechanical optima.
- Keep the schematic scene separate from the reduced-order CoM/support trace and independent articulated screen.
- Distinguish analytical checks, numerical/mechanics tests, browser assertions, historical old-bundle reports, and final integrated UI evidence.
- Keep final rebuilt-bundle, demo and archive acceptance marked pending until matching evidence is recorded; script availability and a report-directory name are not passing results.
- Identify the independent learning plant whenever using its metrics; retain its failed holdout.
- Do not claim novel capture-point theory, full-body contact validation, continuous-time or hardware feasibility, safety, deployment, or a percent gain.
- Keep the private input resume and contact information out of source archives and public assets.
