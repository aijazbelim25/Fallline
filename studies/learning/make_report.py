"""Generate the numeric research report from measured JSON artifacts."""
import json
from pathlib import Path

ROOT = Path(__file__).parent
r = json.loads((ROOT/'results'/'results.json').read_text(encoding='utf-8'))
f = json.loads((ROOT/'results'/'followup.json').read_text(encoding='utf-8'))
a = json.loads((ROOT/'verification.json').read_text(encoding='utf-8'))
ev = r['evaluations']

rows = []
for method, label in [('ideal_envelope','Ideal delay-aware capture envelope'),
                       ('fitted_scalar','Train-fitted single scalar × envelope'),
                       ('linear','Learned linear physics residual'),
                       ('quadratic','Learned quadratic physics residual — primary'),
                       ('raw_quadratic','Raw-input quadratic ridge — no physics anchor'),
                       ('no_actuator','Physics residual without lag/slew features')]:
    x = [ev[k]['boundary'][method]['mean_abs_pct_error'] for k in ('test','family_holdout','design_ood')]
    values = [f'{v:.2f}%' if v < 1000 else f'{v:.3e}%' for v in x]
    rows.append('| '+label+' | '+' | '.join(values)+' |')
error_table = '\n'.join(rows)
rows = []
for method in ('fitted_scalar','quadratic','quadratic_lower90_empirical'):
    m = ev['test']['classification'][method]
    rows.append(f"| {method} | {m['balanced_accuracy']*100:.2f}% | {m['false_safe']} / {m['predicted_recovered']} | {m['false_failed']} |")
class_table = '\n'.join(rows)
rows = []
for name in ('train','validation','calibration','test','family_holdout','design_ood'):
    d = r['splits'][name]
    rows.append(f"| {name} | {d['n_designs']} | {d['n_scenarios']} | {d['n_rows']} |")
split_table = '\n'.join(rows)
rows = []
for method, m in f['counterfactual']['aggregate'].items():
    rows.append(f"| {method} | {m['verified_successes']} | {m['simulation_calls_total']} | {m['minimum_grid_cost_found']} | {m['mean_regret_when_successful']:.4f} |")
search_table = '\n'.join(rows)
ci = ev['test']['paired_uncertainty']
summary = a['computed_summary']

text = f'''# FALLLINE learning feasibility study

## Decision

**Conditional GO: a physics-anchored recovery-boundary surrogate as an explicitly fallible explanatory instrument. NO-GO: an autonomous learned recovery controller or an unqualified “AI improves recovery” claim.** Keep exact simulation and verified, cost-ordered counterfactual search as the product's authority. Learning can support a side-by-side prediction-versus-replay laboratory after the actual physics contract is agreed; it is not justified as a required accelerator for this tiny plant.

This is a **different ankle-only lag/slew plant, not the stepping core**. It actually generated data, fitted models, evaluated disjoint robot/scenario groups, exposed a catastrophic structural generalization failure, ran a bounded counterfactual search, and reproduced the numerical artifacts. The primary held-out boundary MAPE is **{ev['test']['boundary']['quadratic']['mean_abs_pct_error']:.2f}%**, versus **{ev['test']['boundary']['fitted_scalar']['mean_abs_pct_error']:.2f}%** for a trained scalar baseline. But unseen asymmetric pulses broke the primary learner, and learned search found fewer minimum-cost interventions than a simple baseline. Those negative findings are retained, not removed.

**Not a production model:** the plant is deliberately disposable and independent of the parent's unagreed API. Discard fitted weights as application assets; none are exported. No neural policy, browser JSON model, installed packages, production files, configuration, memory, skills, credentials, downloaded papers, prompts, or private resume data are included. This study owns only `studies/learning/*` and this report.

## 1. Competing approaches and chosen contribution

| Approach | Actual engineering question | Main confound / fair baseline | Decision |
|---|---|---|---|
| Small residual action policy: bounded correction on top of a tuned controller | Does learned state-dependent feedback enlarge this controller's recovery basin under modeled actuator limitations? | First compare tuned PD/capture-point control, a gain search with equal rollout budget, and identical observation/latency/action limits. A policy can exploit coarse integration or improve a deliberately weak controller. | Defer. Meaningful only after plant, failure criteria, actuator physics and baseline tuning are frozen. Not trained here. |
| Learned recovery-boundary surrogate: predict controller-specific critical impulse conditional on robot and pulse | Can data explain the gap between an ideal capture envelope and actual constrained recovery, and reveal where the approximation fails? | A single fitted derating factor, linear residual, raw-input learner, omitted-actuator ablation, and exact replay are strong cheap controls. | **Choose for the feasibility experiment.** A compact ridge model is inspectable, reproducible, offline, and does not need a GPU. Advisory only. |
| Active/adversarial test selection or surrogate-guided intervention search | Can a finite simulator budget expose more distinct failures or locate a lower-cost verified repair? | Compare cost-ordered grid / random or space-filling selection at equal simulator-call budget. An adversary that merely maximizes push magnitude teaches little; adaptively sampled failure frequency is not deployment risk. | Keep direct optimization as the default. The exploratory learned proposal ranking here saved calls but worsened grid-optimality. A learned sampler is not yet justified. |

Residual learning as superposition of a conventional controller and a learned correction is established prior art, not a novel FALLLINE invention.[2] Capture-point methods already connect recovery feasibility to simplified walking models and reachable support regions.[1] Adaptive stress testing already frames simulator failure discovery as a sequential optimization problem; this spike does **not** implement or claim to reproduce that full RL method.[3] FALLLINE's defensible contribution would be an unusually inspectable engineering workflow and honest experimental study, not a new control algorithm.

## 2. Disposable model and target — read before interpreting numbers

This is an **ankle-only, sagittal, constant-height linear inverted pendulum (LIP)**, not a stepping biped, rigid-body simulation, physical robot, digital twin, or hardware safety result. It uses a modeled center-of-pressure actuator. The controller is fixed throughout all learned/baseline comparisons:

```text
omega = sqrt(g / h)
a = min(foot_half_length, torque_limit / (mass*g))
xdd = omega^2 * (x - p) + F(t)/mass
p_command = clip(2*x + 2*v/omega, -a, a)
```

After trigger latency, `p` follows its command with first-order lag and a slew cap. All episodes start at `x=v=p=0`; there is no sensor noise or held-out initial-state study. The CoP and applied force are held during each exact LIP state transition. Thus the plant transition is exact for the held quantities, but the sampled feedback and actuator coupling still have time-discretization error. The impulse waveform is normalized numerically to integrate to the requested impulse. Both push signs are symmetric by construction; signed replay is tested.

- Integration interval: `{r['physics']['dt_s']}` s; evaluation horizon: `{r['physics']['horizon_s']}` s.
- Synthetic proxy failure: contact-friction demand exceeds `mu`, or `abs(x) > 0.35*h`. This excursion threshold is an explicit engineering proxy, not a certified fall criterion.
- “Recovered” means no prior proxy failure and terminal `abs(x) <= 0.05*a`, `abs(v) <= 0.05*omega*a`. Changing the horizon/tolerances changes the label.
- Torque-to-CoP mapping assumes constant vertical load; it is not a motor torque-speed/thermal/transmission model. No leg inertia, foot lift, impact, terrain, knee limits, full friction cone, multi-step strategy, or 3D certification is present.
- **Target:** critical push impulse in N·s for this frozen controller, pulse and finite-horizon criterion. It is **not** the robot's viability kernel or the best achievable recovery under all possible control policies.

The ideal analytical baseline is independently derived from this reduced model's divergent state. Let `S = integral(exp(-omega*t)*f_unit_impulse(t) dt)` and response delay be `d`. Allowing ideal instantaneous CoP authority after the delay gives:

```text
J_ideal = mass * omega * a * exp(-omega*d) / S
```

It ignores actuator lag/slew and is an optimistic capture envelope, not a prediction that the implemented controller will recover. The learned model predicts `log(J_critical/J_ideal)`; the scalar baseline fits one global log-derating factor on training labels only.

## 3. Dataset, finite budget and leakage controls

Inputs are synthetic draws, not manufacturer specifications or a claim about an existing robot. Nominal sampling ranges in the script are: mass 5–35 kg; height 0.35–0.95 m; foot half-length 0.035–0.12 m; torque capacity 0.3–1.8 times `mass*g*half_foot`; actuator lag 0.005–0.08 s; CoP slew 0.10–1.20 m/s; trigger latency 0.005–0.12 s; friction 0.25–0.9; pulse duration 0.025–0.20 s. Training pulse families are rectangular, half-sine and symmetric triangular. The structural holdout uses front-loaded triangular and separated double pulses. The design-OOD holdout increases height/lag and reduces slew/relative torque authority; see `make_split` for the exact draws.

| Split | Robot designs | Scenario templates | Boundary targets |
|---|---:|---:|---:|
{split_table}

Each split is a Cartesian block of independently generated robot-design and pulse-scenario banks. Seeds are explicitly `101–106` for design draws and `201–206` for scenario draws in split order above. A scenario ID is a pulse template; its impulse variants and boundary-search calls stay within its split. **No random row split.** Both exact numeric robot tuples and exact numeric scenario tuples are checked disjoint across all **{a['independent_split_pairs_checked']}** split pairs, not merely differently named IDs. The ordinary test holds out both new robot designs and new draws from the same pulse families; it does not test a new morphology topology. Structural family and design-OOD results are separate.

Each target is obtained by a bracket check plus bounded bisection with `{r['physics']['boundary_bisection_iterations']}` iterations. Missing brackets raise an error instead of inventing labels. There are **{r['total_boundary_targets']:,}** saved boundary labels. The primary generation/evaluation/numerical-audit run executed **{r['trajectory_evaluations_total']:,}** individual trajectory evaluations; the exploratory intervention grid added **{f['counterfactual']['oracle_simulator_trajectories']:,}**, for **{summary['primary_plus_followup_trajectory_evaluations']:,}** in that study. The independent full rerun repeats the original workload. These counts exclude the small unit-test workload. Data generation is finite and neither an enormous dataset nor endless training.

Allowed model features are available before the rollout: nondimensional lag, slew authority, latency, duration, pulse first/second moments, relative foot authority and friction authority. IDs, boundary labels, terminal state, first-failure events, and post-failure quantities are **not** model inputs. Standardization and feature-range limits use training rows only. Waveform moments are known from the requested forcing function, not inferred from outcomes. `raw_quadratic` is an explicit ablation using raw mechanical parameters without the analytical envelope anchor.

Future product datasets must group *all* descendants of a robot family, disturbance template, initial-state seed and counterfactual search together. If several morphologies share CAD/actuator ancestry, split at that ancestry rather than by almost-identical parameter rows. The final frozen test should include new robot families and push families not used for tuning or acquisition, and must be regenerated when the physics contract changes.

## 4. Reproducible fitting and actual held-out results

The primary model is closed-form L2-regularized polynomial regression of a log-boundary residual, not a manually coded “AI” score. A coefficient vector is solved from simulated training labels; a unit test verifies that changing the labels changes predictions. This experiment used the existing `py -3.12` + NumPy `{r['runtime']['numpy']}` on CPU only; no GPU or torch claim is made, and no installation was needed.

The model family was specified before evaluating test outcomes; regularization was selected on validation MAPE from the script's fixed grid. Primary selected alpha: `{r['hyperparameter_selection']['quadratic']['selected_alpha']}`. Calibration is separate and not used for fitting or selecting alpha. Bootstrap fits resample whole training robot groups, not individual duplicate scenario rows. No fitted model coefficients are exported or reused as production assets.

**Boundary mean absolute percentage error; lower is better:**

| Method | New designs + same pulse families | Unseen pulse families | Design OOD |
|---|---:|---:|---:|
{error_table}

The primary ordinary-test gain over the scalar baseline is **{summary['test_mape_improvement_percentage_points']:.2f} percentage points**, but only within this experiment's same-family regime. Two-way cluster bootstrap (robot and scenario axes) gives an approximate 95% MAPE interval of **[{ci['mape_95pct_two_way_bootstrap'][0]:.2f}%, {ci['mape_95pct_two_way_bootstrap'][1]:.2f}%]**; the paired gain interval is **[{ci['paired_mape_improvement_pp_95pct'][0]:.2f}, {ci['paired_mape_improvement_pp_95pct'][1]:.2f}] percentage points**. These are finite-sample empirical uncertainty estimates over the sampled block, not a physical-robot guarantee. Five train-design bootstrap refits produced ordinary-test MAPE from **{summary['training_design_bootstrap_mape_min']:.2f}% to {summary['training_design_bootstrap_mape_max']:.2f}%**, showing some training-set sensitivity.

Independent probe impulses are drawn once per held-out robot/scenario row and are verified with actual simulation. All methods classify exactly the same probes. “False-safe” here means the surrogate predicts recovery but this reduced-model controller failed its criterion; it is not a statement of real hardware safety.

| Method | Ordinary-test balanced accuracy | False-safe / predicted-recovered probes | False failures |
|---|---:|---:|---:|
{class_table}

**Negative finding:** the polynomial extrapolates catastrophically on new pulse families. Its tiny-variance training pulse first-moment feature is near symmetric, while front-loaded pulses shift it far outside that support; the largest standardized family-holdout feature magnitude was **{a['diagnostics']['family_holdout']['max_abs_standardized_feature']:.2f}**. The learner's exponentiation creates enormous finite errors (the implementation clips the log output for numerical finiteness, not to hide the failed cases). The scalar baseline wins this regime. The linear residual also loses to the scalar on those unseen families. The OOD design gain is not decisive; its paired bootstrap gain interval crosses zero. Do not replace these findings with an average over all holdouts.

## 5. Uncertainty, abstention and its limits

A separate calibration bank supplies a nominal-90% **empirical** multiplicative interval. Each calibration robot contributes its maximum absolute log error across its scenario rows; a finite-sample quantile gives log-radius **{r['calibration']['log_radius']:.6f}**. On the ordinary test it covers **{ev['test']['uncertainty']['row_coverage']*100:.2f}%** of rows and all scenarios for **{ev['test']['uncertainty']['all_scenarios_per_design_coverage']*100:.2f}%** of robot groups. Coverage drops to **{ev['family_holdout']['uncertainty']['row_coverage']*100:.2f}%** for unseen pulse families and **{ev['design_ood']['uncertainty']['row_coverage']*100:.2f}%** for design OOD. The lower endpoint trades false-safe predictions for false failures; observed zero false-safe probes is **not** proof of zero risk.

Do not call this a conformal guarantee: this dataset uses shared scenario banks inside design blocks, with different banks across splits, and OOD interventions violate simple exchangeability. Weighted conformal methods require additional covariate-shift conditions, including a known or reliably estimated density ratio; those requirements were not implemented here.[4] For a later properly justified calibration study, use independently sampled scenario bundles per robot group or one independently drawn scenario per calibration robot, define the group-level target first, and check the corresponding assumptions. Report empirical coverage by robot/pulse strata regardless.

After seeing the first run, an **explicitly exploratory** follow-up added a strict raw-parameter range check, known-pulse-family check and training-feature box check. It accepted **{f['strict_gate']['test']['accepted']} / {f['strict_gate']['test']['total']}** ordinary-test rows (accepted-subset MAPE **{f['strict_gate']['test']['accepted_boundary_mape_pct']:.2f}%**) and rejected every structural-family and design-OOD row. Rejection means **abstain and run the simulator**, not predicted failure. This is a conservative support check, not a sophisticated OOD detector. It cannot establish safety for points inside the box. Because it was added after observing diagnostics, confirmatory performance needs a fresh untouched test bank before any product claim.

## 6. Exploratory counterfactual search — measured tradeoff, not a win story

Without refitting on test labels, the follow-up constructed **{f['counterfactual']['cases']}** held-out cases at a push above each base boundary. The oracle boundary sets only the evaluation challenge; it is not a predictor input or a label supplied to proposal ranking. Each case has **{f['counterfactual']['candidates_per_case']}** possible torque/lag/slew interventions. Full enumeration supplies evaluation-only oracle outcomes; planners may verify at most **{f['counterfactual']['verification_budget_per_case']}** proposals per case. Every returned success is checked against an actual simulator rollout. Candidate ranking may extrapolate, but it never substitutes a prediction for verification.

Synthetic cost is `(torque_multiplier-1) + 0.6*(1-lag_multiplier) + 0.3*(slew_multiplier-1)`. It is a declared dimensionless preference, not money, manufacturing cost, mass, or a physically optimized actuator package. Oracle feasibility and optimality refer only to this finite candidate grid, not continuous/global mechanical design. **{f['counterfactual']['oracle_feasible_cases']}** cases have a feasible intervention in the grid.

| Planner | Verified successes | Simulator calls | Minimum-grid-cost solutions found | Mean cost regret among successes |
|---|---:|---:|---:|---:|
{search_table}

Learning reduced verification calls, but **did not increase successful cases and found fewer minimum-cost repairs**. Initial training labels alone cost **{summary['boundary_targets_train_trajectory_calls']:,}** trajectory evaluations; the small downstream call saving does not amortize training. Moreover, the entire evaluation-only intervention batch took **{f['counterfactual']['oracle_batch_seconds']:.3f} s** on this machine. For such a cheap plant, plain verified optimization is already fast and easier to trust. This is why learned acceleration is optional rather than a product requirement.

## 7. Numerical tests, reproducibility and actual artifacts

`verify.py` read the saved CSV/JSON back, checked cardinalities and recomputed every reported boundary MAPE and classification confusion matrix. It found the dataset and prediction CSVs **byte-identical** on a complete second run; evaluation, hyperparameter, bootstrap, numerical-audit, calibration and leakage sections matched exactly. Timing/source-manifest differences are intentionally not treated as numerical nondeterminism.

- **{a['unit_tests_run']} tests pass:** exact constant-force LIP transition; zero-input recovery, push-sign symmetry, deterministic replay and actuator bound; unit-impulse normalization and valid boundary bracket; fitted-model sensitivity/determinism; false-safe metric sanity; support-check rejection.
- Monotonicity audit: **{r['numerical_audit']['monotonicity_design_scenarios']}** design/scenario pairs × **{r['numerical_audit']['impulse_levels']}** impulse levels, **{r['numerical_audit']['nonmonotone_transitions']}** nonmonotone recovery transitions. This is a sampled audit, not proof of global monotonicity.
- Halving the time interval changed audited boundaries by median **{r['numerical_audit']['fine_vs_nominal_median_relative']*100:.3f}%**, maximum **{r['numerical_audit']['fine_vs_nominal_max_relative']*100:.3f}%**. The actuator update remains an approximation; do not interpret sub-percent fitted errors as exact physics.
- Primary wall time: **{r['runtime']['elapsed_seconds']:.2f} s**. Batch-32 inference versus bisection timing is stored in JSON, but no browser speedup or hardware-independent performance claim is made.
- Source SHA-256 hashes and artifact hashes are saved in `verification.json`; the initial results retain their execution-time source manifest. The final test suite adds the later strict-gate regression.

Project paths in this repository:

```text
docs/LEARNING_STUDY.md                       this report
studies/learning/main.py                     disposable dynamics + ridge learner + metrics
studies/learning/run_experiment.py           deterministic generation / fitting / evaluation CLI
studies/learning/followup.py                 explicitly exploratory gate + verified search
studies/learning/make_report.py              report generator from measured JSON artifacts
studies/learning/test_spike.py               numerical / leakage / learning regression checks
studies/learning/verify.py                   read-back + rerun verification
studies/learning/results/dataset.csv         all input tuples and real searched boundary labels
studies/learning/results/predictions.csv     every held-out prediction, probe, outcome and failure label
studies/learning/results/results.json        primary measurements, selected hyperparameters, worst errors
studies/learning/results/followup.json       gate, search cases, oracle costs and method outcomes
studies/learning/rerun/                      independent regenerated CSV/JSON artifacts
studies/learning/verification.json           PASS audit, reproducibility checks and hashes
```

From `studies/learning/`, with a Python that already has compatible NumPy:

```bash
python -m unittest -v test_spike
python run_experiment.py --out results
python followup.py
python run_experiment.py --out rerun
python verify.py
python make_report.py
```

On the observed Windows machine, the equivalent optional interpreter is `py -3.12`:

```bash
py -3.12 -m unittest -v test_spike
py -3.12 run_experiment.py --out results
py -3.12 followup.py
py -3.12 run_experiment.py --out rerun
py -3.12 verify.py
py -3.12 make_report.py
```

No network, installs, credentials, downloaded papers, prompts, or private resume material are required. Byte identity is demonstrated only in the observed local environment, not promised across BLAS versions/platforms. The saved CSV/JSON outputs are regenerated from these scripts; fitted coefficients are kept in memory only and are not application assets.

## 8. Gate for the real build

1. Agree the physics/failure/actuator contract with the physics workstream. Discard this spike's fitted coefficients; regenerate all labels against the agreed version. Freeze controller tuning and a transparent counterfactual-cost definition before comparison.
2. Keep direct simulation, deterministic replay, failure events and cost-ordered verified search complete without learning. The schematic 3D view must be driven by the measured reduced state and labeled accordingly.
3. If learning remains worthwhile, make the contribution the **gap between analytical optimism, learned approximation and replayed outcome**, with inspectable counterexamples. Do not promise universal recovery improvement. Display supported-domain limits and abstentions alongside validation metrics.
4. Train on sufficiently varied known forcing shapes without letting low-variance features explode silently. Any revised basis/shape coverage requires new validation, calibration and untouched structural holdouts; the exposed holdout cannot be reused as a fresh success test.
5. Compare exact search, one-scalar baseline, linear residual and proposed model on identical held-out inputs. Report MAPE/upper error tails, classification false-safe counts with denominators, coverage by group, verified search success, minimum-cost regret, simulator calls, and total training/amortization cost. Include failed and impossible interventions.
6. Export a compact JSON predictor only after the above passes and browser numerical parity is tested. Include feature/units definition, physics/controller/failure-criterion versions, source/data hashes, split seeds, training support and calibration provenance. No exported predictor is supplied by this spike.
7. If learning cannot beat a cheap, well-tuned baseline on a *predeclared relevant metric* with uncertainty and acceptable OOD handling, ship the nonlearned co-design/autopsy lab and publish the negative learning study. That is stronger than decorating a deterministic simulator with an “AI” label.

## Verdict: PARTIAL

**Validated:** bounded offline data generation, meaningful supervised boundary fitting, double-group leakage controls, ablations, empirical uncertainty, actual replay verification, and reproducible local artifacts. **Invalidated:** unqualified cross-family generalization and a claim that learned intervention ranking finds better/minimum-cost repairs. **Unresolved:** final plant fidelity and whether any learned acceleration adds product value once its training and validation cost is counted. This study must not be read as a stepping-core result.

## Sources

[1] https://cs.cmu.edu/~cga/legs/Pratt_Goswami_Humanoids2006.pdf  
[2] https://arxiv.org/html/1812.03201v2  
[3] https://arxiv.org/html/1811.02188  
[4] https://arxiv.org/abs/1904.06019
'''
report = ROOT.parent.parent/'docs'/'LEARNING_STUDY.md'
report.write_text(text, encoding='utf-8')
print(f'Wrote {report}; words={len(text.split())}; all numeric tables generated from saved measurements.')
