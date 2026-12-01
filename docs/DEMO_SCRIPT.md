# FALLLINE demo script

A short spoken walkthrough for the currently verified browser path. It demonstrates an inspectable synthetic experiment, not a physical robot.

## Before opening the browser

From `C:/Users/aijaz/Projects/Fallline`:

```sh
node scripts/serve.mjs
```

Open `http://127.0.0.1:4168`. Use the included build for the recorded path. If rebuilding first, run `npm ci --ignore-scripts`, `npm test`, `npm run build`, then `npm start`. Do not present a new build as verified until the parent reruns the matching tests and browser checks.

The checked-in recording was made with:

```sh
py -3.12 scripts/record_demo.py --url http://127.0.0.1:4168/
```

The server must already be running. The recorded facts are in `reports/demo/fallline-demo-facts.json`; the exported B run is `reports/demo/fallline-demo-b.json`.

## Three-minute talk track

### 0:00-0:30 — Frame the question

> This is FALLLINE, a local biped push-recovery experiment. I apply one signed impulse, let a declared one-step controller search a finite set of swing plans, and keep the resulting trajectory for inspection. The dark specimen is an explanatory view of the recorded state; it is not a physics engine running behind the animation.

> The current evidence uses reduced-order core `fallline-rom-1.0.1`. I am showing a model and workflow, not a hardware claim.

### 0:30-1:00 — Establish baseline A

Open the `challenge` case and leave **Challenge impulse** selected.

> The nominal push is `+23.2 N·s`. Baseline A is run `fallline-286c33f1e2e74a4d`. The checked evidence gives it no reduced-order certificate and stops the replay at a friction validity guard at about `1.256896 seconds`. That is a model-validity boundary, not a simulated physical fall.

Select the event and scrub around it.

> The slider, event list, sample table and margin readout all point to the same recorded time. Rendering is not reintegrating the equations.

### 1:00-1:45 — Run the gear intervention

Select **Find gear repair** and wait for the worker result.

> This is a finite search, not a guess. It preserves the `+23.2 N·s` impulse and changes only the declared gear field for this repair. The verified result changes gear ratio `12 -> 15`.

> Trial B is run `fallline-008994598ffc4eb6`. It is a captured reduced-order run with `701` samples and a `3.5 second` terminal time. The selected plan swings for `0.33 seconds` to `0.630 meters`, touches down at `0.400 seconds`, and reports reduced-order peak motor utilization of about `0.996994`.

### 1:45-2:15 — Compare A and B

Activate the A/B comparison and scrub to a shared time. The recorded demo used `0.754 seconds` and showed both views.

> A and B share the replay clock, so this is a comparison of two recorded runs at one time, not two independently animated guesses. On a narrow screen the explicit A/B selector keeps both paths available; the checked recording used `390x844` with B active.

If showing the export:

> The downloaded JSON is the actual selected B run. The demo facts confirm that its ID matches `fallline-008994598ffc4eb6` and that it contains `701` samples.

### 2:15-2:40 — Show the second repair only if useful

If there is time, return to baseline and select **Find latency repair** independently.

> The separate verified latency search changes `70 milliseconds -> 55 milliseconds`. Its run is `fallline-d78adb07d0aa9782`. This is another finite nearest-success result, not a continuous optimum, and it is not the same browser recording as the gear demo.

### 2:40-3:00 — Close with the limits

> The campaign retains `210` matched cases and `630` policy rows, plus `6` separate edge rows. Those rows are synthetic outputs from `fallline-rom-1.0.1`; their certificate yields are not robot success rates.

> `plan.capacity` is a verified requested-impulse lower bound for a certified step, not a maximum-capacity measurement. The independent articulated two-link screen is kept separate and can disagree with the reduced-order screen. It is not full-body contact validation.

> The reduced-order core remains `fallline-rom-1.0.1`; the separate articulated diagnostic is `1.0.3`. Matching final review repairs, rebuilt-browser verification, captioned demo and extracted-archive gates must pass before presenting the package as complete. The evidence reports identify the exact tested snapshots.

## Do not say during the demo

- "The robot recovered" or "this proves hardware safety." Say "the declared reduced-order run received a certificate."
- "Maximum capacity increased" or "gear 15 can handle X." Use the lower-bound and finite-search wording above.
- "The optimizer found the best mechanism." Say "nearest success in the tested finite family."
- "Full-body physics," "continuous-time proof," "physical fall simulation," or "commercial actuator validation."
- That an independent articulated peak is a contradiction or a hardware failure. It is a separate prescribed-trajectory screen.
- That the redesign, final visual acceptance, archive, release, security or performance gates have passed unless the parent has freshly verified them on the integrated source.

## Evidence used for this script

- [`reports/model-verification.json`](../reports/model-verification.json): core version, baseline and repair run IDs, repair fields, plan values and sampled utilization.
- [`reports/demo/fallline-demo-facts.json`](../reports/demo/fallline-demo-facts.json): browser recording IDs, shared replay time, export identity, sample counts, viewport and logged errors.
- [`reports/benchmark.json`](../reports/benchmark.json): matched-case and edge-row counts and policy denominators.
- [`docs/CONTRACT.md`](CONTRACT.md), [`docs/MODEL.md`](MODEL.md), and [`docs/EVALUATION.md`](EVALUATION.md): model, certificate, search and metric boundaries.
- [`docs/MOTION_REFERENCES_V2.md`](MOTION_REFERENCES_V2.md): reference and permission boundary for any future animation work; it is not evidence that third-party components were integrated.
