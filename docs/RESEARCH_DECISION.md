# Why this project, and what it does not claim

## Decision record

Three concepts were compared during independent research: payload-aware mobile-manipulator feasibility (LOADSHIFT), motion-to-load structural link design (LOADPATH), and constrained standing push recovery (FALLLINE). The subjective weighted scores were close: 85, 84 and 83 respectively. These scores are judgments about fit/buildability/demo clarity, not experimental measurements. FALLLINE was selected for the specific biped-design audience and the clarity of a matched mechanical-intervention experiment, while acknowledging the larger modeling burden. The alternative recommendations were not hidden or treated as disproved.

The question is deliberately narrower than “build an intelligent humanoid”: **when does instantaneous capture screening disagree with a finite-time, actuator-screened one-step attempt, and which tested design change restores a certificate under the same physical impulse?**

Capture-point analysis and the flywheel extension existed before this project.[1] Joint adjustment of step timing and location is established research, not an algorithm invented here.[2][3] The project's contribution is its implementation, transparent constraint accounting, experiment records, replay/paired intervention workflow, and the evidence quality of its evaluation.

## Scope decisions

- Use an exact constant-height sagittal LIPM kernel and a declared equivalent-swing actuator screen. These are fast enough to inspect locally without learned inference.
- Preserve the difference between a geometric/analytic capture bound, a feasible candidate on a finite grid, a replayed certificate, and a settled terminal trace.
- Report friction or reach exits as **model invalidity**, never a physically simulated torso-floor collision.
- Changing gearing updates speed authority and reflected rotor inertia as well as available moment. Synthetic motor assumptions are not a component recommendation.
- Include an independent prescribed two-link trajectory load audit, but do not call it a coupled articulated contact simulation or hardware validation.
- Do not add an uncalibrated thermal model merely to make the project sound more advanced. Identified component/duty-cycle parameters would be needed for that separate study.
- Keep the learning study separate: its ankle-only lag/slew plant is not the application's finite-time stepping plant. Its trained coefficients must never appear as predictions for the application.
- Use exact evaluator-verified finite-family repair search in the application. Do not call a first success a continuous/global mechanical optimum.

## Reference reproduction, not application performance

The archived Python spike and independent analytic fixtures are in `studies/reference/`. They were rerun from the project directory. The spike reproduced its published internal figures: 19.8341369283 N·s for fixed-400 ms stepping and 21.9726847922 N·s for time/location search on its declared grid. It also reproduced the 23.2 N·s ratio-12 failure and the nearest successful integer-ratio intervention 12 → 15 in that spike's search family. These are synthetic reduced-model research results, **not production JavaScript benchmark results** and not robot measurements.

The same spike retained a negative uncertainty result: 71 of 256 perturbed plants retained the nominal near-boundary plan's defined certificate. This is not an empirical population failure probability, a noisy-sensor experiment or a hardware safety guarantee. The 11 independently authored analytical checks also passed; they check reference mathematics, not application integration.

Use `reports/benchmark.json`, the production tests and browser report for application evidence. A disagreement with the spike must be explained by actual sampling/constraint differences or fixed as a bug; it must not be hidden by copying its headline numbers into the app.

## Interface decision

Primary surface: **Operate / Inspect**. The recovery folio uses a pale continuous working plate, a specimen, an evidence margin and a common time gutter. It is not a centered marketing hero or a card dashboard. Motion explains selection, disclosure and registered comparison; the sampled physical state never eases toward a prettier pose. Inspiration is documented in `docs/INTERFACE.md`; original procedural geometry replaces downloaded robot/marketing assets.

## Sources

[1] https://www.cs.cmu.edu/~cga/legs/Pratt_Goswami_Humanoids2006.pdf
[2] https://arxiv.org/abs/1610.02377
[3] https://arxiv.org/abs/1703.00477
