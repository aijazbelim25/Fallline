# FALLLINE

**Biped recovery lab**

FALLLINE is a local engineering experiment: apply a signed push impulse, inspect a constrained one-step recovery attempt, change a declared design assumption, and compare the two recorded trajectories at the same time.

The scientific question is narrow: **when does an optimistic capture screen disagree with a finite-time, actuator-screened recovery attempt, and which tested intervention restores a certificate under the same impulse?**

The application uses an exact constant-CoP sagittal linear inverted pendulum transition, finite-foot support, reaction delay, a prescribed swing, and reach/contact/equivalent-actuator screens. It stops the replay at a model-validity guard rather than continuing ideal forces beyond its assumptions. A certificate applies to the declared model, controller, grid and sampled actuator screen. It is not proof that a physical robot can recover.

## Run the included build

Requires Node.js 22.12 or newer. From the extracted `Fallline` directory:

```sh
node scripts/serve.mjs
```

Open `http://127.0.0.1:4168`. This serves the included `dist/` directory on loopback only. Do not open `index.html` with `file://`; the application uses an ES-module worker. The built demo does not require an account, API key, internet connection, GPU or Python. A generated 2D renderer is available when WebGL cannot be used, or explicitly at `http://127.0.0.1:4168/?renderer=2d`.

## Rebuild from source

```sh
npm ci --ignore-scripts
npm test
npm run build
npm start
```

The lockfile pins Three.js, Anime.js and esbuild. Installation needs access to the package registry; the running application loads its code and fonts locally. `PORT` can select another loopback port if 4168 is occupied.

The build intentionally includes public source maps with embedded source for inspection. They are not a privacy boundary: serve only the generated `dist/` tree and keep private inputs and credentials out of the project. The source archive is also intentionally inspectable.

## A short experiment

1. Leave **Challenge impulse** selected. The nominal impulse is +23.2 N·s. Read the no-certificate outcome, then inspect the event list and the eventual guard stop. An unsuccessful finite search is not evidence that every controller would fail.
2. Seek with the replay slider, timestamp input, sample buttons or recorded events. Pose, margins and traces come from the recorded run; rendering does not integrate the physics.
3. Select **Find gear repair**. This enumerates a declared integer-ratio family from baseline A and evaluates each candidate with the same impulse and other assumptions. Read the tested-candidate count and actual returned trial B, rather than treating the proposal as verified in advance.
4. Compare A and B at the shared time. On narrow screens, use the explicit A/B view selector. A run that reaches its terminal boundary has no physical continuation beyond it.
5. Reload or choose a case to reset the comparison, then try **Find latency repair** independently. The search changes latency only; it does not silently lower the push.
6. Open **Change a limit** to make a manual draft. The recorded result remains stale until a valid rerun completes. Invalid inputs cannot create a replacement success.
7. Export the actual JSON run or event/sample CSV. The CSV has heterogeneous `recordType=event` and `recordType=sample` rows, so its total row count is larger than the number of trajectory samples.

The negative and zero-impulse presets exercise sign symmetry and the quiet equilibrium. **Reduce presentation motion** removes presentation transitions without suppressing explicitly requested replay.

## What is implemented

- Deterministic reduced-order solves, signed disturbances, finite time/location planning and cost-ordered finite gear/latency repair searches.
- A worker RPC boundary that preserves request identity and reports validation, worker and timeout failures.
- A procedural 3D explanatory specimen and a generated 2D fallback, with an evidence margin, shared replay, recorded traces, parameter drafts and actual exports.
- An independent planar two-link prescribed-trajectory inverse-dynamics screen attached to the exported result. Its synthetic load assumptions are separate from the reduced-order certificate; it does not feed contact or swing reactions back into that solve.
- A reproducible matched-policy campaign that retains uncertified outcomes and separates edge probes.
- A separate, reproducible ankle-only learning study that retains catastrophic pulse-family extrapolation and worse minimum-cost search results. No learned model controls the application.

## Evidence and reproduction

The numerical, browser and package evidence are separate. The reduced-order core remains `fallline-rom-1.0.1`; the independent articulated diagnostic is `1.0.3`. Its foot/contact continuity correction is documented in [reports/mechanics-foot-identity-fix.md](reports/mechanics-foot-identity-fix.md). It uses the source's grounded-contact convention, not persistent physical limb identity, and does not alter the core certificate.

The native SVG recovery chart is integrated in `app.mjs`: actual A/B runs feed the chart, the cursor follows shared replay time, explicit chart seeks select recorded samples, and case reset destroys the old component. See [docs/TRACE_COMPONENT.md](docs/TRACE_COMPONENT.md). The rebuilt redesign passed 112 Node tests, 174 motion assertions, 128 browser assertions per engine, 11 layout checks per engine, and 12 focused accessibility engine-scenarios across Chromium, Firefox and WebKit. The captioned final recording is in `reports/demo-redesign/`; see [the integrated acceptance record](reports/redesign-release-readiness.md). Archive-specific verification is recorded separately alongside the ZIP under `artifacts/`. The inspected `reports/local-integrated-motion-green/report.json` is **not green**: it records 37/40 passing assertions and 3 failures in Chromium. Its directory name is not an acceptance verdict. Older bundle reports and injected-source-CSS checks do not certify the final build; see [docs/VISUAL_QA.md](docs/VISUAL_QA.md).

| Evidence | Entry point |
|---|---|
| Product and claim boundaries | [docs/CONTRACT.md](docs/CONTRACT.md) |
| Equations, guards, actuator screen and planning limits | [docs/MODEL.md](docs/MODEL.md) |
| Independent two-link audit and synthetic assumptions | [docs/MECHANICS.md](docs/MECHANICS.md) |
| Matched-policy campaign definitions and denominators | [docs/EVALUATION.md](docs/EVALUATION.md) |
| Campaign rows and separate edge/repair evidence | `reports/benchmark.json`, `reports/campaign.csv` |
| Actual cross-browser checks and their failure semantics | [docs/BROWSER_TEST_PLAN.md](docs/BROWSER_TEST_PLAN.md), `reports/browser/report.json` |
| As-built interface, motion and accessibility limits | [docs/INTERFACE.md](docs/INTERFACE.md) |
| Integrated recorded-sample chart contract and QA provenance | [docs/TRACE_COMPONENT.md](docs/TRACE_COMPONENT.md), [docs/VISUAL_QA.md](docs/VISUAL_QA.md) |
| Separate learning experiment, including negative results | [docs/LEARNING_STUDY.md](docs/LEARNING_STUDY.md), `studies/learning/` |
| Independent review findings and corrective evidence | `reports/review-*.md`, `reports/*review-fixes.md` |
| Research decision and primary-source attribution | [docs/RESEARCH_DECISION.md](docs/RESEARCH_DECISION.md) |
| Build and integration history | [docs/BUILD_LOG.md](docs/BUILD_LOG.md) |

JavaScript production and infrastructure tests:

```sh
npm test
```

Live application acceptance, with the build already serving:

```sh
python tests/browser_checks.py --url http://127.0.0.1:4168 --engines chromium,firefox,webkit --out reports/browser
```

The browser harness needs Python with Playwright and the requested browser executables installed. On the verified Windows setup, use `py -3.12` in place of `python`. It exercises real worker results, responsive layouts, keyboard/time controls, exports, stale inputs, finite repairs, reduced motion, WebGL-unavailable startup and runtime context loss; external runtime requests and unhandled page errors fail the run.

Other checks:

```sh
python -m unittest discover -s tests -p 'test_*.py' -v
node scripts/verify_numerics.mjs
python studies/reference/05-reference-checks.py
npm run benchmark
```

The default campaign is deliberately larger than a unit test and may take several minutes. A complete JSON artifact is not proof that its wrapper exited successfully: check the process exit and `execution.status`, retained row counts, errors and model version. See the build journal for the initial wrapper timeout and subsequent evidence.

For the independent learning experiment, follow `studies/learning/README.md`. It needs NumPy; the application itself does not. The analytical Python reference checks, learning-study tests, synthetic infrastructure fixtures and actual browser assertions must not be combined into a claimed physical validation count.

## Source package

```sh
python scripts/package_source.py
```

The packager allowlists source, local assets/licenses, documentation, reports, studies and the prebuilt demo, plus a SHA-256 manifest. It excludes `node_modules`, Git state, local diagnostic directories, recursive archives, caches and database/log files. The private input résumé and contact details are not project assets. The release path is `artifacts/Fallline-source.zip`. Its companion `artifacts/release-verification.json` records the actual manifest, extracted-startup and export results; `artifacts/rebuild-verification.json` records fresh extracted-source reproduction. Check those receipts rather than inferring a pass from script availability. The final captioned demo is `reports/demo-redesign/fallline-demo.webm`; the older `reports/demo/` remains explicitly historical.

## Boundaries

FALLLINE does not implement walking, a physical falling simulation, coupled full-body rigid-contact dynamics, impacts/compliance, terrain, thermal design, commercial actuator validation, autonomous learning control or hardware safety certification. The finite search is not a global optimum. A sampled motor screen is not a continuous-time proof. The schematic specimen is not an articulated dynamics measurement.

The contribution is the inspectable implementation and evaluation workflow, not a claim to have invented capture-point theory or established new hardware capability.

Project code: MIT. Keep the separate runtime/font notices in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) with redistributions.
