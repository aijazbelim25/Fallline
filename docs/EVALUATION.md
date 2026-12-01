# FALLLINE campaign evaluation

## Purpose and scope

The campaign compares the declared one-step policies in `docs/CONTRACT.md`; it is an evaluation harness, not a new recovery algorithm. Results are synthetic model outputs under the stated assumptions. They are not held-out hardware data, hardware-safety evidence, or evidence of training or learned control.

The scientific comparison is instantaneous capture screening versus the bounded, finite-time controller search while the declared actuator, contact, reach, and friction constraints are applied. Every policy in a matched case uses the same mass, signed impulse, gear ratio, delay, and other configuration fields.

## Default manifest

`createCampaignManifest()` constructs a fixed Cartesian manifest with no random sampling:

- 7 impulses: `-35, -23.2, -12, 0, 12, 23.2, 35` N·s
- 5 gear ratios: `8, 12, 16, 20, 24`
- 6 delays: `0.03, 0.05, 0.07, 0.09, 0.11, 0.13` s
- 210 matched scenarios and 630 policy rows (3 policies per scenario)

Impulse signs are mirrored in the design; zero impulse is retained as a quiet case. Cases use the same declared base configuration (32 kg mass, 0.72 m height, 0.94 m leg length, 0.09 m half-foot, 22 N·m ankle authority, 0.65 friction coefficient, and 0.65 m maximum step) unless the manifest factory receives an explicit base configuration.

The policy definitions are:

1. `ankle`: ankle-only baseline.
2. `fixed`: fixed-duration 400 ms stepping baseline.
3. `search`: bounded search over the contract's swing-time and step-position grid.

The core owns the policy mechanics and validation. The manifest does not add model parameters such as a separate fixed-duration input field.

Two probes are run separately from the matched campaign: a high-impulse impossible-capture probe and an invalid-contact/configuration probe. They appear in `edgeResults`, not in matched policy rates or capacity summaries. If a core call throws, its matched row is retained as `model-invalid` with null unavailable measurements and an error diagnostic; an edge-probe exception is likewise retained separately. Such failures are not silently dropped or counted as captures.

## Report contents and denominators

`npm run benchmark` writes `reports/benchmark.json` and `reports/campaign.csv`.

The JSON retains the manifest definition, all matched rows, edge results, each policy outcome and certificate, terminal time, plan, ideal bounds, margins, search resolution, and model version. It also includes:

- counts calculated from manifest and retained data;
- per-policy row, certificate, failure, and finite-capacity counts, with each rate using that policy's own row denominator;
- capacity summaries grouped by gear ratio, delay, and policy;
- capacity-gain comparisons paired by case ID against the ankle baseline. Each comparison reports its finite-capacity paired denominator and the signed mean of candidate-minus-ankle capacity differences. Missing capacities are excluded from that paired capacity calculation, not treated as zero;
- selected matched-case gear and latency repair results, including the core's evaluated candidates and outcomes. The selected case is `+23.2 N·s`, gear ratio 12, and 70 ms latency (the nominal contract impulse, with matching campaign design values);
- a bounded gear frontier from `searchEnvelope` at the selected matched impulse and delay;
- predeclared sensitivity checks: a finer grid (`2.5 ms`, `2.5 mm`, 161 actuator samples) and signed impulse perturbations of `-0.5` and `+0.5` N·s at the selected case;
- failures and unavailable margins explicitly represented as `null` where not measurable.

`plan.capacity` is a reported plan value in N·s, not a consistently estimated maximum. In core `fallline-rom-1.0.1`, a certified step stores the verified requested impulse as a **lower bound**. Ankle bounds and unsuccessful finite-search estimates have different semantics. Consequently `meanCapacity`, `capacityByDesign`, and the legacy `capacityGain` / `meanAbsoluteGain` fields summarize reported values; their signed candidate-minus-ankle differences must **not** be presented as gains in maximum recoverable impulse. The report definition includes machine-readable interpretation and limitation fields. Certificate rates, with their retained-row policy denominators, remain meaningful for the declared matched campaign. No field is an observed hardware threshold.

The CSV contains one row per matched case-policy pair and retains unsuccessful outcomes. It is a flat comparison table; repair attempts and the separate edge probes remain in the JSON report.

The serializer sorts JSON object keys and converts non-finite numbers to `null`; the runner emits no wall-clock measurements in the numerical report. Identical core outputs therefore produce reproducible numerical JSON without timing noise. The core contract remains responsible for deterministic model outputs and stable run IDs.

## Running and interpretation

Run the campaign after `src/core/model.mjs` is integrated:

```sh
npm test
npm run benchmark
```

The benchmark command exits non-zero and records a blocked or partial status if the core is missing or required calls fail; it does not substitute fixture results for a model run. A partial report keeps completed rows and records failed operations. Check `execution.status` and `execution.commands` before interpreting a report. Run the benchmark from the project root so output paths resolve to the project reports directory.

This is a bounded policy-family comparison, not proof of global optimality or generalization. A no-certificate result is limited to the declared controller/grid and constraints. Synthetic assumptions, model omissions, and evaluator behavior remain part of the result.
