# FALLLINE — working project brief

Status: concept under independent research, not a claim of a novel scientific algorithm.

## Who this is for

A flagship open-source engineering portfolio project tailored to a Mechanical Engineering undergraduate also studying Data Science, with CAD, 3D printing, ESP32 mecanum robotics, a robot arm, actuator sizing, and agricultural robotics experience. The source resume is private and must not be copied into the public repository. Prior portfolio projects already cover inverse kinematics (Kinema), bearing DSP/classification (RotorLab), and DC motor control (Benchloop); this build must contribute a different workflow.

## Working product hypothesis

A robot recovery/autopsy and co-design laboratory. Apply a perturbation; inspect a reproducible reduced-order simulation; identify the first failed constraint; search for a successful intervention; compare mechanical/controller changes under identical disturbances. A simulation-linked interactive robot and failure timeline make the engineering inspectable instead of merely decorative.

The final plant, experiment, and learning approach will be selected only after independent feasibility research. The interface must describe its actual model rather than presenting schematic kinematics as full rigid-body/contact physics.

## Non-negotiable deliverables

- A working modular local application, not a proposal, static mockup, API wrapper, or marketing site.
- Real simulation at the center of the user workflow; deterministic seeds and replayable inputs.
- A meaningful experimental contribution: optimization/counterfactual search, and learning only where it supports a defensible held-out experiment.
- Clear baselines, explicit simulation assumptions, failures preserved, and no invented performance numbers.
- Original composition with motion informed by real references. No generic hero-plus-cards dashboard, default violet gradients, idle decorative particles, or fake counters.
- Reduced-motion support, keyboard interaction, responsive layouts, visible focus, and readable technical measurements.
- Reproducible commands, tests, benchmark/evaluation records, data/model provenance, source/licenses, and evidence-backed resume bullets.
- A locally working demo and source package. Publication, cloud purchases, paid inference services, and physical hardware purchases are outside the current authorization.

## Scope and resource policy

Prioritize depth and quality over minimizing model token usage. Parallelize independent reasoning and non-overlapping code ownership, not duplicated work or uncontrolled loops. Do not modify Hermes configuration, other profiles, or save a standing token-spending preference. Keep project code in this repository and disposable research under F:/hermes/cache/scratch/flagship-research.

## Verification gates

1. Numerical: analytic/reference checks, zero-input behavior, parameter bounds, finite state, deterministic replay, convergence/sensitivity, and causal event labeling.
2. Experimental: independently generated train/validation/test groups where learning is used, baseline and ablation on identical held-out inputs, and explicit negative findings.
3. Product: controls operate real computations, reset/replay/export work, invalid input is rejected, and animations never misrepresent measurements.
4. Browser: console/network errors, desktop/mobile layouts, keyboard/touch paths, reduced motion, and relevant accessibility audits.
5. Packaging: a fresh/extracted copy starts with documented commands; artifact links, reports, and numerical claims match actual execution.

## Parallel research ownership

- 01-concepts: competing concepts, differentiation, demo narrative.
- 02-physics: equations, assumptions, numerical feasibility.
- 03-design: original interface/motion direction and source references.
- 04-learning: meaningful learning/optimization experiment and leakage controls.
- 05-audit: prior art, skeptical model/claims review, acceptance tests.

Production file contracts will be added after the research decision. Subagents must not commit, publish, edit each other's files, or change installed skills.
