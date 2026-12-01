import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { DEFAULT_CONFIG, MODEL_VERSION, flow, solve, findRepair, swingAt } from '../src/core/model.mjs';
import { auditRun } from '../src/mechanics/two-link.mjs';

// Independent release probes; these do not replace the production test suite.
const checks = [];
const check = (name, condition) => { assert.ok(condition, name); checks.push(name); };
const omega = Math.sqrt(9.81 / DEFAULT_CONFIG.height);
const initial = { x: 0.031, v: -0.17, cop: 0.012 };
let x = initial.x, v = initial.v;
const dt = 0.0001, steps = 20000;
for (let i = 0; i < steps; i++) {
  const k1x = v, k1v = omega ** 2 * (x - initial.cop);
  const k2x = v + dt * k1v / 2, k2v = omega ** 2 * (x + dt * k1x / 2 - initial.cop);
  const k3x = v + dt * k2v / 2, k3v = omega ** 2 * (x + dt * k2x / 2 - initial.cop);
  const k4x = v + dt * k3v, k4v = omega ** 2 * (x + dt * k3x - initial.cop);
  x += dt * (k1x + 2 * k2x + 2 * k3x + k4x) / 6;
  v += dt * (k1v + 2 * k2v + 2 * k3v + k4v) / 6;
}
const exact = flow(initial.x, initial.v, initial.cop, dt * steps, omega);
const rk4Error = { position: Math.abs(exact.x - x), velocity: Math.abs(exact.v - v) };
check('exported exact flow agrees with independently stepped RK4', Math.max(...Object.values(rk4Error)) < 1e-9);

const guards = [28, -28].map(impulse => solve({ ...DEFAULT_CONFIG, impulse, friction: 0.08 }));
const expectedGuard = 0.06519741934904359;
check('both signed latency fixtures stop at the first pre-switch friction crossing', guards.every(r => r.status === 'model-invalid' && Math.abs(r.terminalTime - expectedGuard) < 1e-9));
const narrow = solve({ ...DEFAULT_CONFIG, policy: 'fixed', maxStep: 0.005, footHalf: 0.002, ankleTorque: 0.31392, terminalMargin: 0.0005, friction: 3, legLength: Math.sqrt(0.72 ** 2 + 0.00275 ** 2), impulse: 0.1742680400813072 });
check('the underestimated-envelope counterexample directly certifies its feasible grid point', narrow.certificate === true && narrow.search.planCandidates > 0);
const short = solve({ ...DEFAULT_CONFIG, impulse: 18, horizon: 0.2 });
check('the short replay cannot certify future touchdown', !short.certificate && short.terminalTime === 0.2 && short.plan.touchdown > short.terminalTime && !short.events.some(e => e.type === 'touchdown'));

const baseline = solve(DEFAULT_CONFIG);
check('nominal challenge is retained without a reduced-order certificate', baseline.certificate === false);
const entries = [{ name: 'baseline', run: baseline }];
for (const kind of ['gear', 'latency']) {
  const result = findRepair(DEFAULT_CONFIG, { kind });
  check(`${kind} repair returns an actual evaluator-certified run at the unchanged impulse`, result.found && result.run?.certificate && result.run.config.impulse === baseline.config.impulse);
  const run = result.run;
  const expected = kind === 'gear' ? 'gearRatio' : 'latency';
  const changed = Object.keys(DEFAULT_CONFIG).filter(key => run.config[key] !== baseline.config[key]);
  check(`${kind} repair changes only its declared configuration field`, changed.length === 1 && changed[0] === expected);
  let peak = 0;
  for (let i = 0; i <= 20000; i++) peak = Math.max(peak, swingAt(run.config, run.plan.position, run.plan.duration, run.plan.duration * i / 20000).utilization);
  check(`${kind} repair remains within the synthetic motor envelope on a 20001-point swing check`, Number.isFinite(peak) && peak <= 1 + 1e-8);
  entries.push({ name: kind, run, denseActuatorPeak: peak, candidateCount: result.search?.evaluated ?? null });
}
const runs = entries.map(({ name, run, denseActuatorPeak, candidateCount }) => {
  const before = JSON.stringify(run);
  const audit = auditRun(run);
  check(`${name} independent articulated audit does not mutate the canonical run`, JSON.stringify(run) === before);
  check(`${name} uses the corrected articulated-screen version`, audit.model.version === '1.0.3');
  return { name, id: run.id, modelVersion: run.modelVersion, status: run.status, certificate: run.certificate, terminalTime: run.terminalTime, config: run.config, plan: run.plan, denseActuatorPeak: denseActuatorPeak ?? null, candidateCount: candidateCount ?? null, articulated: { version: audit.model.version, summary: audit.summary } };
});
const hashes = {};
for (const path of ['src/core/model.mjs', 'src/mechanics/two-link.mjs']) hashes[path] = createHash('sha256').update(await readFile(new URL(`../${path}`, import.meta.url))).digest('hex');
const report = { status: 'pass', modelVersion: MODEL_VERSION, checks, checkCount: checks.length, sourceSha256: hashes, independentRk4: { dt, steps, error: rk4Error }, guardTerminalTimes: guards.map(r => r.terminalTime), feasibleCounterexample: { id: narrow.id, certificate: narrow.certificate, plan: narrow.plan }, shortHorizon: { certificate: short.certificate, terminalTime: short.terminalTime, plannedTouchdown: short.plan.touchdown }, runs, limitations: ['Finite-grid reduced-order recovery only.', 'Dense actuator samples do not prove continuous-time or hardware feasibility.', 'Articulated screen prescribes motion with synthetic parameters; it is not coupled contact validation.', 'This script is a release probe, separate from reference fixtures and live browser acceptance.'] };
const target = resolve(import.meta.dirname, '../reports/model-verification.json');
await writeFile(target, `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify({ report: target, status: report.status, checkCount: checks.length, modelVersion: MODEL_VERSION, runs: runs.map(r => ({ name: r.name, id: r.id, certificate: r.certificate, denseActuatorPeak: r.denseActuatorPeak, articulatedPeak: r.articulated.summary.maxUtilization, articulatedPeakStatus: r.articulated.summary.maxUtilizationStatus })) }, null, 2));
