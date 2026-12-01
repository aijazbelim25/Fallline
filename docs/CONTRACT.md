# FALLLINE v1 — implementation and evaluation contract

## Decision

Build the **recovery folio**, an Operate/Inspect surface: pale mineral paper, a persistent schematic robot, an evidence margin, a shared time gutter, and registered A/B replay. Research compared LOADSHIFT, LOADPATH and FALLLINE (subjective scores 85/84/83); select FALLLINE for its biped relevance and unusually clear paired experiment, accepting its greater modeling risk. This is an original implementation and evaluation workflow, not a new recovery algorithm.

The scientific question is: how much does instantaneous capture screening overestimate this declared one-step controller family when finite swing time, contact/reach and a speed-dependent equivalent actuator are enforced; can a bounded, evaluator-verified design intervention repair the same impulse?

Do NOT implement thermal, full contact dynamics, locomotion, autonomous learned control, or hardware-safety claims. Learning research found poor extrapolation and inferior minimum-cost repair ranking; exact verified search is the application authority. The separate disposable learning study may be published as a negative result, never reused as this stepping model's predictor.

## Stack and ownership

Static vanilla ES modules, Three.js 0.187.0, Anime.js 4.5.0 for presentation only, esbuild 0.28.2. No runtime network/API keys. Node's test runner. Python 3.12 Playwright is available. Project root `C:/Users/aijaz/Projects/Fallline`.

- Core owner: `src/core/*`, `tests/core*.test.mjs`, `docs/MODEL.md`.
- UI owner: `index.html`, `src/ui/*`, `public/*`, `docs/INTERFACE.md`.
- Mechanics owner: `src/mechanics/*`, `tests/mechanics*.test.mjs`, `docs/MECHANICS.md`.
- Parent owns `src/client.mjs`, `src/worker.mjs`, build/serve/benchmark scripts, integration tests, reports and release documentation. No parallel overlapping edits. Children do not commit, publish, change skills/configuration or touch the private resume.

## Core API: `src/core/model.mjs`

Export `MODEL_VERSION`, `DEFAULT_CONFIG`, `validateConfig(config)`, `flow(x,v,u,dt,omega)` returning `{x,v}`, `motorAvailable(config,jointSpeed)`, `swingAt(config,position,duration,elapsed)`, `searchEnvelope(config, options={})`, `solve(config)`, `findRepair(config, options={kind:'gear'})`, `sampleRun(run,time)`.

All physical fields SI; configuration is FLAT, JSON-serializable:

```js
{
 mass:32, height:0.72, legLength:0.94, footHalf:0.09,
 ankleTorque:22, friction:0.65, maxStep:0.65, latency:0.070,
 gearRatio:12, efficiency:0.85, motorStall:2, motorNoLoad:220,
 rotorInertia:0.00012, swingInertia:0.35, swingRadius:0.65,
 swingGravity:7.3575, swingDamping:0.10, terminalMargin:0.005,
 impulse:23.2, policy:'search', dt:0.005, horizon:3.5
}
```

`validateConfig` returns a normalized complete config or throws a descriptive RangeError/TypeError. Reject unknown numeric nonfinite values, invalid enums and implausibly large workloads. Policies `search`, `fixed` (0.4 s), `ankle`. Sensible finite UI ranges are documented by the core owner. No external force waveform: one signed impulse at t=0 through the CoM. Zero impulse must remain upright without a step.

`flow` is the exact constant-CoP LIPM transition, omega=sqrt(9.81/height). The impulse adds impulse/mass to velocity exactly once. Cop half-authority b=min(footHalf,ankleTorque/(mass*9.81)). Delay holds CoP=0. Positive/negative maximum-braking CoP thereafter. A small impulse uses a stationary capture CoP after delay if contact/reach allow; otherwise finite-time stepping. All signs mirror.

One-DOF equivalent swing: q=(stepPosition/swingRadius)*(10r^3-15r^4+6r^5), r=elapsed/duration; I=swingInertia+gearRatio^2*rotorInertia; demand=I*qdd+swingDamping*qd+swingGravity*sin(q). Available=efficiency*gearRatio*motorStall*max(0,1-gearRatio*abs(qd)/motorNoLoad). This is a declared symmetric conservative sizing screen, not a real four-quadrant motor/controller simulation. Synthetic actuator values, no commercial specifications.

Search bounded time [0.12,0.65] s and positive step [0.005,maxStep] m. Default grid 5 ms / 5 mm, actuator samples >=81; dense replay >=401. Return all resolution and sampling counts. Terminal interior margin is 5 mm. Account for pre/post touchdown friction and stance-leg reach, and analytic extrema between events. A no-plan answer is restricted to the grid/policy class. No exhaustive/global all-controller optimality claim. Do not assume a monotonically feasible actuator envelope without checking.

`searchEnvelope` returns `{frontier:[{duration,position,capacity,utilization}], best:{duration,position,capacity,utilization}|null, meta:{...}}`. It may cache by the complete design fields, never by impulse alone. A fixed-duration policy selects duration=0.4 only. Include exact maxStep in grids if not an exact cell multiple.

`solve` returns:

```js
{
 id, modelVersion, config,
 status: 'captured'|'no-certificate'|'model-invalid',
 certificate: boolean, settled:boolean, terminalTime:number,
 plan: {kind:'ankle'|'step'|'none', duration,position,touchdown,utilization,capacity},
 ideal:{instantBound,ankleBound},
 search:{timeStep,positionStep,actuatorSamples,...},
 summary:{captureMargin,peakMotorUtilization,minFrictionMargin,minReachMargin,...},
 samples:[{
   t,x,v,xi,copCommand,cop,stanceFoot,swingFoot,swingHeight,phase,
   ankleMoment,fx,fz,frictionMargin,reachMargin,captureMargin,
   motorRequired,motorAvailable,motorSpeed,motorUtilization
 }],
 events:[{id,t,type,label,detail,constraint}]
}
```

Every number finite, or `null` for unsupported/unavailable. Sample foot horizontal trajectory is the same quintic as the equivalent joint; visual clearance `0.06*16*r*r*(1-r)*(1-r)` is explanatory, not collision-checked. Phase `latency`, `swing`, `capture`, `saturated`, `idle`.

A successful support exchange preserves x/v. Cop after touchdown equals xi if admissible, otherwise clipped to new support. Select a feasible plan for the impulse; when none exists, replay the maximum-capacity valid actuator plan as a clearly failed capture attempt (never fabricate a successful foot teleport). Stop at the first friction/reach validity crossing, root-refined inside a sample interval; final physically valid sample sits on the boundary. Before this, failed terminal capture is an event, not a physical fall. Include exact delay/touchdown event samples even off dt. `certificate` means terminal capture and all declared guards pass, not physical safety. Settled additionally requires |v|<0.005 m/s, |x-cop|<0.002 m continuously for 0.2 s; horizon may be insufficient while a certificate remains valid.

Events include impulse, reaction, touchdown, capture or no-certificate, model-invalid and settled where applicable. Give exact recorded times and units in details. No 'root cause' prose. Direct sampling returns the last sample with t<=requested clamped time (ledger, scene and table share it). No render frame integration.

IDs derive deterministically from model version and stable full configuration; never random Date.now IDs. Identical input => identical JSON excluding explicitly separate timing diagnostics.

`findRepair(config,{kind})`: gear candidates integer 4..48 sorted by |ratio-original| then ratio, skipping original; latency candidates decrease in 5 ms increments including zero. Preserve impulse and all other assumptions. Return `{kind,found,config,run,changed:[{field,before,after}],search:{domain,cost,resolution,evaluated,attempts}}`. Each attempt records candidate and outcome. A result is the nearest successful candidate in this finite ordered family, only after real `solve`; do not call it a global mechanical optimum. On no success, run/config=null and found=false.

## Independent articulated screen

`src/mechanics/two-link.mjs` exports `inverseKinematics(x,z,params)`, `forwardKinematics(q,params)`, `inverseDynamics(q,qd,qdd,params,baseAcceleration={x:0,z:0})`, `auditRun(run,options={})`.

Declare a planar 2R leg, SI, q1 measured from +x and q2 relative. Throw for unreachable IK rather than clamping materially invalid inputs. Test FK/IK, static gravity, mass-matrix symmetry/positive definiteness, zero-gravity inertial loads and moving-base terms independently. `auditRun` uses the real CoM/foot trace, labels differentiated trajectory loads as a screen, reports unavailable/singular samples explicitly, and returns `{model,assumptions,limits,summary, samples}`. It is NOT a coupled multibody contact rollout or proof of joint tracking. Do not make this independent screen silently change the equivalent-swing core's outcome. Use synthetic leg mass/inertia and a stated actuator envelope; report any disagreement. Model omissions are part of the result.

## Worker/client protocol

UI imports `compute(action,config,options={})` from `../client.mjs` (relative from src/ui/app.mjs). Promise resolves the data payload, rejects on worker errors. Actions `solve` => run (parent adds optional `.articulated` audit); `repair` => findRepair result, audited run if found. Parent handles worker message id and error shape. UI owns request-generation identities so stale results cannot replace selected/current configuration. No simulated progress percentage.

UI entry `src/ui/app.mjs`; imports `./styles.css`. Build to `dist/assets/app.js`, worker at `dist/assets/worker.js`; index uses `/assets/app.js` and `/assets/app.css`. Support static paths relative when possible. Public files copied into dist. UI may import DEFAULT_CONFIG/sampleRun from core, but expensive solving belongs in the worker.

Stable browser controls: `#case-select`, `#play`, `#restart`, `#time`, `#time-input`, `#run-trial`, `#repair-gear`, `#repair-latency`, `#export-json`, `#export-csv`, `#reduce-motion`; parameter input IDs `param-gearRatio`, `param-latency`, `param-impulse`. Native controls and accessible names. Cases challenge, gentle, negative, quiet are actual configurations, not stored fake results.

Expose read-only diagnostics `window.__fallline.getState()` => `{baseline,trial,time,playing,dirty,renderMode}` for tests (can be large; tests select fields before returning). Initial solve paused at first reported no-certificate/validity event; no autoplay. One authoritative shared time for A/B, same camera/scale. A terminal run freezes with its actual terminal label. No physical collapse animation. Draft edits are prominently stale until solved; invalid numeric input cannot submit a successful-looking trial. Local model details, actual numeric sample table/event list, real JSON/CSV export, keyboard access, 320px reflow, live reduced-motion support, and generated 2D fallback are required.

## Evaluation and release gates

1. Unit/analytic tests: exact flow vs independent RK4 and published fixture, equilibrium, symmetry, impulses, monotone clock, event ordering, guard crossing, contact/reach, actuator speed/inertia trade-off, deterministic exports, valid configuration and finite fields.
2. Bounded campaign: fixed manifest of impulse signs/magnitudes, gear ratios and delays; compare ankle, fixed-400ms and time/location search with identical input. Retain every outcome, margins, timing, fidelity label. Separately show gear frontier and nearest repair with failed smaller candidates. No performance claim until actual run.
3. Sensitivity: finer planning/actuator sampling, repeatable perturbation campaign, negative cases retained. No random frame splits or fake training. Reproduce the separate exploratory learning study only under its own explicit different model.
4. Product: real case compute, seek/event/time identity, draft/run/discard, repairs, registered comparisons, numeric evidence, exports, live motion reduction, normal touch scrolling and WebGL-loss fallback. Test desktop and 320/390/768/1024 widths; browser logs must be clean. Third-party runtime network blocked.
5. Independent review of core and integrated UI, fix material findings and rerun. Record exact commands/results and screenshots. Package source without private resume, secrets, node_modules or research prompt/media collections. Verify extracted copy builds/tests. No remote publication or user-name Git identity changes.
