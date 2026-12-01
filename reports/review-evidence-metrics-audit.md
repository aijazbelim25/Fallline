# FALLLINE campaign and learning-study audit

Date: 2026-12-01 (workspace session). Scope: read-only audit of the completed default campaign artifacts, a small reproducible campaign slice, and the separate learning-study reproducibility workflow. No implementation, tests, scripts, study inputs, or parent-owned benchmark outputs were edited.

## Campaign evidence

The parent-run default benchmark process exceeded its 240-second wrapper, but the completed report was present and independently read. I did **not** rerun the default benchmark and do not infer an exit code from the wrapper timeout.

- `reports/benchmark.json`: 9,639,126 bytes; `execution.status=complete`; 210 manifest cases; 630 expected and retained matched rows; 6 separate edge rows; `retainedFailures=398`.
- `reports/campaign.csv`: 161,456 bytes; 630 data rows. The CSV row set matches JSON `(caseId, policy)` pairs exactly, has no duplicates, and contains no edge rows.
- Recomputed from retained JSON rows: 232 `captured` certificates and 398 `model-invalid` outcomes. The 398 are all non-certificate rows; there were no matched solve/search exceptions. The policy-specific denominators are 210 each:

| Policy | Certificates / rows | Certificate yield | Finite capacity rows | Mean reported plan capacity (N·s) |
|---|---:|---:|---:|---:|
| ankle | 30 / 210 | 14.29% | 210 | 6.2104 |
| fixed | 90 / 210 | 42.86% | 210 | 17.1941 |
| search | 112 / 210 | 53.33% | 210 | 16.8266 |

- Paired capacity calculations use 210 finite matched pairs for each comparison. Recomputed mean candidate-minus-ankle deltas are **+10.9837 N·s** for fixed and **+10.6161 N·s** for search. Each has 180 positive and 30 zero deltas, with none negative in this report. Capacity is the core's reported `plan.capacity`, not a hardware threshold.
- The 398 non-certificates are reported as `model-invalid`, not physical falls. The core emits that status when its reduced-order friction/reach validity guard is reached; its contract explicitly says no physical fall is simulated. Therefore `retainedFailures` and per-policy `failures` are counts of uncertified rows, not physical failure counts or hardware failure rates. Certificate yields use the full retained-row denominator, including model-invalid rows; interpret them as conservative certificate yield.
- Edge probes are separated correctly: 3 high-impulse and 3 invalid-contact rows occur only in JSON `edgeResults`; none are in matched rows or CSV. The three invalid-contact calls throw and are retained as `model-invalid` edge diagnostics; the high-impulse probes return guard-invalid runs. Inspect `edgeResults` in addition to `execution.status` when looking for expected edge exceptions.
- The report's selected nominal case is +23.2 N·s, gear 12, 70 ms. The verified finite-family gear repair attempts `[11,13,10,14,9,15]` and first succeeds at 15; latency attempts `[0.065,0.060,0.055]` s and first succeeds at 55 ms. Returned runs are certified. These are nearest successes in the declared finite candidate orders, not global mechanical optima.
- The report has no timing/elapsed fields. A repeat of a 3-case focused campaign produced byte-identical canonical numerical reports. The separate learning verifier also intentionally compares numerical sections separately from timing.

### Metric/reporting caveats

1. `failures`/`retainedFailures` is computed as retained rows minus certificates and includes `model-invalid` guard outcomes and any caught matched solve exception. A scratch injection confirmed a thrown matched row is retained with outcome `model-invalid`, `certificate=false`, null capacity, and an error diagnostic. It is therefore not a physical outcome. In that partial report `execution.commands.solve` was still `true` because the flag means at least one solve succeeded; use `execution.status` and `execution.errors`, not that boolean alone, to determine whether all matched operations completed.
2. `docs/EVALUATION.md` calls the paired statistic a “mean absolute capacity difference”; implementation computes the signed mean of `candidateCapacity - ankleCapacity` (`src/evaluation/campaign.mjs`). The current report has no negative deltas, so the reported numbers equal the mean absolute differences here. The label/definition would diverge if future campaign rows contain negative gains.

## Focused campaign reproduction

Command: `node F:/hermes/cache/scratch/fallline-review-evidence/review-20261201-1/focus.mjs`.

- Used a temporary manifest with impulses `[-0.2, 0, 0.2]`, gear 12, 70 ms latency, and `maxStep=0.1`; this is a focused evaluator check, **not** a substitute for the default campaign.
- Complete result: 3 cases, 9 unique matched rows, 3 rows per policy, and 6 separate edge rows. Repeat serialization matched exactly; report timing field absent.
- Injected one matched fixed-policy solve exception: report became `partial`, retained all 9 rows, and kept the thrown row as `model-invalid` with null capacity. Its policy aggregate included one uncertified row. Temporary JSON/CSV are under the scratch directory above.

## Learning-study reproduction and separation

The learner is a **different ankle-only lag/slew plant**, not the FALLLINE stepping core and not application authority. No fitted weights are exported or reused. Reproduction ran on a scratch copy of `studies/learning` with Python 3.12.10 and NumPy 2.5.1; the repository study files were not regenerated in place.

Commands run in the scratch copy:

```text
py -3.12 -m unittest -v test_spike
py -3.12 run_experiment.py --out results
py -3.12 followup.py
py -3.12 run_experiment.py --out rerun
py -3.12 verify.py
```

Results: 6/6 unit tests pass; read-back verification `PASS`; 2,272 boundary labels and 1,024 prediction rows; all 15 split-pair leakage checks clean. Dataset and predictions CSVs are byte-identical to the repository artifacts and to the independent scratch rerun; primary numeric sections and follow-up aggregates match. Result JSON timing differs as expected and is not part of numerical identity.

Measured evidence from the reproduced artifacts:

- Ordinary held-out block (384 rows): quadratic physics-residual MAPE **4.6789%** vs trained scalar-envelope baseline **23.9518%**, a **19.2729 percentage-point** improvement. The paired two-way bootstrap interval is **[6.2794, 38.6309] pp** for that sampled block; it is not a physical guarantee.
- Structural pulse-family holdout (256 rows): primary MAPE **2.6464e14%** vs scalar **18.8877%**. The largest standardized family-holdout feature magnitude is 53.19. This catastrophic extrapolation is retained and disqualifies an unqualified generalization claim.
- Design OOD: primary 19.6274% vs scalar 31.5360%, but paired improvement interval **[-6.1045, 32.0220] pp** crosses zero; not a decisive win. Empirical interval coverage also falls to 48.44% on family holdout and 63.80% on design OOD; the study claims no conformal guarantee.
- Exploratory support gate accepted 270/384 ordinary-test rows (accepted-subset MAPE 4.4582%) and rejected all family-holdout and design-OOD rows to simulator fallback. This is post-diagnostic exploratory evidence, not a fresh confirmatory result.
- In 24 counterfactual cases with 36 candidates each (14 grid-feasible), cost-order and learned-guided planners each obtained 13 verified successes. Learned guidance used 101 simulator calls vs 136 (25.74% fewer), but found only 7 minimum-grid-cost solutions vs 13 for cost-order; mean successful regret was 0.0692 vs 0.0000. The initial training boundary search alone required 9,216 trajectory calls; the full 864-trajectory follow-up batch took about 0.093 s on this machine. No demonstrated net value for this cheap plant.

## Defensible portfolio-level claims

- FALLLINE: “Built/reviewed a deterministic synthetic evaluation pipeline over 210 matched cases (630 policy rows), preserving all outcomes and separating six edge-probe rows; reported certificate yield by policy as 14.3%, 42.9%, and 53.3% under a declared reduced-order model.” State plainly that these are certificates/model outcomes, not physical-robot success rates.
- FALLLINE capacity comparison: “The bounded synthetic report returned +10.98 N·s fixed and +10.62 N·s search mean plan-capacity deltas vs ankle over 210 finite pairs.” Qualify as model/grid capacity, not observed threshold or hardware performance.
- Separate learning study: “Reproduced a 2,272-label offline study with six tests and 15 split-overlap checks; the primary fit reached 4.68% MAPE on 384 same-family held-out rows vs 23.95% for a scalar baseline, but failed catastrophically on unseen pulse families (2.646e14% vs 18.89%).” Preserve both halves of the result and identify the ankle-only model.
- Search study: “Across 24 exploratory cases, learned ranking cut verification calls from 136 to 101 but matched only 7/13 minimum-grid-cost solutions vs 13/13 for cost-order, with the same 13 verified successes.” This is a useful negative result, not an AI-improves-recovery claim.

Avoid presenting model-invalid rows as physical falls, capacity as a measured threshold, the learner as the stepping-core predictor/controller, the MAPE as hardware generalization, or the local timing as a portable speedup.

## Commands and verification

- `npm test` — **68 passed, 0 failed** (4.27 s).
- `node .../focus.mjs` — focused campaign/report assertions passed, including denominator, edge separation, throw retention, deterministic serialization, and timing separation.
- The Python scratch reproduction above — **6 tests passed** and `verify.py` returned `PASS`.
- Read-only default-report audit — JSON/CSV counts, uniqueness, policy denominators, finite-capacity means, paired deltas, and repair attempt order independently recomputed and passed assertions.

## Files and scope

Created only `reports/review-evidence-metrics-audit.md` and `reports/review-evidence-metrics-audit.json` as project findings. Temporary scripts and regenerated study artifacts are under `F:/hermes/cache/scratch/fallline-review-evidence/review-20261201-1/`. Parent-owned `reports/benchmark.json` and `reports/campaign.csv` were read, not written. No project source, test, script, or study input was changed.
