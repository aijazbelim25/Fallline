# FALLLINE handoff

## What this project is

FALLLINE is a local, inspectable biped push-recovery experiment. It applies a signed impulse to a finite-foot sagittal reduced-order model, replays the recorded trajectory, and tests a bounded design change against the same input. The browser scene is explanatory; it does not integrate physics during rendering.

The frozen reduced-order core remains `fallline-rom-1.0.1`. The independent articulated diagnostic is `1.0.3`, retaining the earlier off-grid touchdown correction and adding the resolved-foot/grounded-contact continuity fix. `reports/mechanics-foot-identity-fix.md` records 22/22 focused tests and 91/91 full-suite tests for that source snapshot; these are not final browser acceptance. This is source-convention-based inference, not proof of physical limb identity: there are no persistent limb IDs, and distinct feet coincident at the same grounded point remain indistinguishable. The core and its certificate are unchanged.

The native SVG chart is integrated: `app.mjs` mounts it with actual A/B runs, shared replay `setTime`, recorded-sample `onSeek`, and `effectiveReducedMotion`, then destroys it on case reset. The rebuilt browser/motion/accessibility gates and the new captioned demo passed; see [the current acceptance record](../reports/redesign-release-readiness.md). Archive verification and fresh-source reproduction have separate receipts under `artifacts/`. The inspected `reports/local-integrated-motion-green/report.json` records **37/40 passing assertions and 3 failures in Chromium**, not a green verdict; see [VISUAL_QA.md](VISUAL_QA.md).

## Exact local startup

From `C:/Users/aijaz/Projects/Fallline`:

```sh
# Existing included build
node scripts/serve.mjs
```

Open `http://127.0.0.1:4168`. The server is loopback-only and serves `dist/`. Do not open `index.html` with `file://`; the application uses an ES-module worker. If WebGL is unavailable, use the generated fallback at `http://127.0.0.1:4168/?renderer=2d`.

To rebuild from source:

```sh
npm ci --ignore-scripts
npm test
npm run build
npm start
```

The project requires Node.js `>=22.12.0`. The included build needs no account, API key, network connection, GPU, or Python at runtime. `PORT` may select another loopback port if 4168 is occupied.

For the recorded browser demo, start the server separately, then run:

```sh
py -3.12 scripts/record_demo.py --url http://127.0.0.1:4168/ --out-dir reports/demo-redesign --label final
```

That command targets `reports/demo-redesign/` without starting or stopping the server. Its recorded final facts match 253 baseline and 701 B samples, the frozen core and diagnostic 1.0.3, with empty runtime/network error lists. The separate `reports/demo/` remains historical pre-redesign evidence.

## Working experiment flow

1. Choose the `challenge` case and leave **Challenge impulse** selected. The nominal input is `+23.2 N·s`.
2. Read the baseline status, model version, event list and timed validity-guard stop. A no-certificate or guard-stop result is limited to the declared policy and model; it is not a simulated physical fall.
3. Scrub with the replay slider, timestamp input, sample buttons, recorded events or integrated CoM chart. Chart hover is preview-only; explicit chart seeks choose actual recorded samples and update shared time. The pose, traces, margins and table are sampled from the recorded run.
4. Select **Find gear repair**. The application evaluates a finite integer gear family from baseline A, preserving the impulse and other assumptions. Read the returned candidate metadata and new run ID; do not treat the proposal as verified before the worker returns a real run.
5. Compare A and B at the same replay time. On a narrow viewport, use the explicit A/B selector.
6. Export the selected B JSON or event/sample CSV. The CSV contains heterogeneous event and sample records, so its row count is not the trajectory sample count.
7. Reload or choose another case before a second experiment. **Find latency repair** is an independent search that changes latency only. **Change a limit** creates a draft; the result remains stale until a valid rerun completes.
8. Use **Reduce presentation motion** or `?renderer=2d` when needed. Reduced motion changes presentation only; it does not remove requested replay or alter model output.

## Saved numerical and historical demo evidence

The following values come from saved evidence, not a claim about hardware or final release readiness. Check each artifact's source/build provenance before presenting it:

- `reports/model-verification.json` records `status: pass` for the `fallline-rom-1.0.1` release probe, including an unchanged-impulse gear repair and latency repair.
- Baseline A: run ID `fallline-286c33f1e2e74a4d`, challenge impulse `+23.2 N·s`, `certificate: false`, with a reported friction validity-guard stop at about `1.256896 s`.
- Gear trial B: run ID `fallline-008994598ffc4eb6`, same `+23.2 N·s` impulse, gear ratio `12 -> 15`, latency unchanged at `70 ms`, `certificate: true`, `701` samples, terminal time `3.5 s`. Its recorded plan is a `0.33 s` swing to `0.630 m`, touching down at `0.400 s`, with reduced-order peak motor utilization about `0.996994`.
- The independent latency repair in the same report changes `70 ms -> 55 ms`; its run ID is `fallline-d78adb07d0aa9782`. It is separate from the recorded gear-demo path.
- The historical, explicitly `pre-redesign` B export in `reports/demo/fallline-demo-facts.json` matches run ID `fallline-008994598ffc4eb6` and contains `701` samples. The recorded shared replay time is `0.754 s`; the narrow recording viewport is `390x844` with view B active. Those demo facts report no page or console errors, but do not certify the redesigned recording or bundle.
- `reports/benchmark.json` retains `210` matched scenarios, `630` policy rows, `398` retained failures, and `6` separate edge rows. Its model-version list contains only `fallline-rom-1.0.1`. The three matched policy certificate yields are `30/210` ankle, `90/210` fixed, and `112/210` search. These are synthetic model certificate yields, not physical success rates.

`plan.capacity` needs special care. For a certified step it is a verified requested-impulse lower bound, not a maximum recoverable impulse. Legacy paired `capacityGain` or capacity-delta fields must not be marketed as physical capacity gains. Keep the independent articulated peaks separate: a reduced-order certificate can coexist with an articulated-screen envelope exceedance because the screen is a separate prescribed-trajectory calculation.

## Scope and limits

FALLLINE implements a constant-CoP sagittal LIPM transition, finite-foot support, reaction delay, prescribed finite-time swing, reach/contact checks and a sampled equivalent motor screen. Planning uses a bounded time/position grid and finite actuator samples. A certificate means that the declared model, controller family, grid, horizon and sampled screen passed; it is not a continuous-time, global-optimum, robot, or safety certificate.

The two-link mechanics result is an independent articulated inverse-dynamics screen with synthetic geometry and motor values. It is not full-body rigid-contact dynamics, a coupled rollout, a joint-tracking proof, or a replacement for the reduced-order certificate. Its peak utilization must remain a separate diagnostic.

The project does not implement walking, a physical falling simulation, coupled full-body impacts or compliance, terrain, thermal/structural design, commercial actuator validation, hardware safety, autonomous learned control, or deployment. The separate learning study is a different ankle-only plant and is not the application authority.

## Evidence map

| Question | Source |
|---|---|
| Product contract, ownership and frozen core | [`docs/CONTRACT.md`](CONTRACT.md) |
| Equations, guards, certificate meaning and repair search | [`docs/MODEL.md`](MODEL.md) |
| Independent mechanics assumptions and limits | [`docs/MECHANICS.md`](MECHANICS.md) |
| Articulated diagnostic 1.0.3 foot/contact fix and inference limits | [`reports/mechanics-foot-identity-fix.md`](../reports/mechanics-foot-identity-fix.md) |
| Campaign manifest, denominators and capacity semantics | [`docs/EVALUATION.md`](EVALUATION.md) |
| Project description and claim checklist | [`docs/PORTFOLIO.md`](PORTFOLIO.md) |
| Exact UI experiment flow | [`README.md`](../README.md), [`docs/DEMO.md`](DEMO.md) |
| Motion references and permissions | [`docs/MOTION_REFERENCES_V2.md`](MOTION_REFERENCES_V2.md) |
| Core/repair verification | [`reports/model-verification.json`](../reports/model-verification.json) |
| Full matched campaign and edge rows | [`reports/benchmark.json`](../reports/benchmark.json), `reports/campaign.csv` |
| Historical browser evidence; use VISUAL_QA for current rebuilt results | [`reports/browser/report.json`](../reports/browser/report.json), [`docs/BROWSER_TEST_PLAN.md`](BROWSER_TEST_PLAN.md), [`docs/VISUAL_QA.md`](VISUAL_QA.md) |
| Integrated chart API and replay contract | [`docs/TRACE_COMPONENT.md`](TRACE_COMPONENT.md), `src/ui/app.mjs` |
| Historical pre-redesign demo facts and export identity | [`reports/demo/fallline-demo-facts.json`](../reports/demo/fallline-demo-facts.json), [`reports/demo/fallline-demo-b.json`](../reports/demo/fallline-demo-b.json) |
| Independent metric audit and caveats | [`reports/review-evidence-metrics-audit.json`](../reports/review-evidence-metrics-audit.json) |

The motion-reference file is guidance only. It documents the exact references and permission boundaries separately; it does not mean that MotionSites, Motion Primitives, Watermelon UI, Kokonut UI, Bklit, or any third-party component was copied or integrated.

## Completion evidence and archive receipts

The integrated source/build and demo gates below were executed. Archive-specific results are authoritative only in the external receipts `artifacts/release-verification.json` and `artifacts/rebuild-verification.json`; this included document does not self-certify its containing ZIP.

- [x] Mount the native recorded-sample chart with actual A/B runs, shared replay, effective reduced motion and reset cleanup.
- [x] Land the articulated diagnostic `1.0.3` grounded-contact inference fix; preserve core `fallline-rom-1.0.1` and the fix report's qualifications.
- [x] Integrate the scoped transport, trace, caption, packaging and privacy findings without changing the frozen core.
- [x] Resolve paused/hidden RAF and chart-identity assertions; rebuilt motion passes 174/174 across three engines.
- [x] Run the integrated build, 112 Node tests, 17 numerical probes, 11 independent reference tests and all browser/accessibility/layout gates; exact commands are retained.
- [x] Inspect actual rebuilt desktop, narrow chart and comparison screenshots; browser tests exercise the generated 2D fallback. Keep the sampled-visual and assistive-technology limits stated in VISUAL_QA.
- [x] Record the captioned final demo, validate every B sample, probe/decode the video and inspect sampled frames.
- Consult the ZIP-specific receipts under `artifacts/` for manifest/content membership, isolated startup/export and extracted-source rebuild verification. Public source maps are intentional; private names and dependency/cache state are excluded.

Checked items refer to executed integrated-build/demo evidence, not hardware validation. Historical reports retain their original failures and snapshot boundaries. No commit or publication is part of this handoff.
