import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_CONFIG, flow, sampleRun, solve, swingAt } from '../src/core/model.mjs';

const finiteTree = value => {
  if (typeof value === 'number') assert.ok(Number.isFinite(value));
  else if (Array.isArray(value)) value.forEach(finiteTree);
  else if (value && typeof value === 'object') Object.values(value).forEach(finiteTree);
};

test('zero push stays upright; signed runs mirror and IDs include full config', () => {
  const zero = solve({ ...DEFAULT_CONFIG, impulse: 0 });
  assert.equal(zero.certificate, true);
  assert.equal(zero.settled, true);
  assert.ok(zero.events.some(event => event.type === 'settled'));
  assert.equal(zero.plan.kind, 'ankle');
  assert.equal(zero.samples[0].x, 0);
  assert.equal(zero.samples[0].v, 0);
  const right = solve({ ...DEFAULT_CONFIG, impulse: 4 });
  const repeat = solve({ ...DEFAULT_CONFIG, impulse: 4 });
  const left = solve({ ...DEFAULT_CONFIG, impulse: -4 });
  assert.deepEqual(repeat, right);
  assert.equal(right.certificate, true);
  assert.equal(left.certificate, true);
  assert.notEqual(right.id, left.id);
  for (let i = 0; i < right.samples.length; i++) {
    assert.equal(right.samples[i].t, left.samples[i].t);
    assert.ok(Math.abs(right.samples[i].x + left.samples[i].x) < 1e-12);
    assert.ok(Math.abs(right.samples[i].v + left.samples[i].v) < 1e-12);
  }
  assert.notEqual(solve({ ...DEFAULT_CONFIG, impulse: 4, friction: 0.64 }).id, right.id);
});

test('23.2 Ns baseline produces a bounded failed best-plan replay, not a fall claim', () => {
  const run = solve(DEFAULT_CONFIG);
  assert.equal(run.status, 'model-invalid');
  assert.equal(run.certificate, false);
  assert.equal(run.plan.kind, 'step');
  assert.ok(run.plan.utilization <= 1);
  assert.ok(run.events.some(event => event.type === 'no-certificate'));
  assert.ok(run.summary.captureMargin < 0);
  assert.ok(Math.abs(run.summary.minFrictionMargin) < 1e-9);
  assert.ok(Math.abs(run.samples.at(-1).frictionMargin) < 1e-9);
  assert.ok(Math.abs(run.terminalTime / run.config.dt - Math.round(run.terminalTime / run.config.dt)) > 1e-3);
  assert.ok(!run.events.some(event => /fall/i.test(event.label)));
  assert.ok(run.samples.some(s => s.t === run.config.latency));
  assert.ok(run.samples.some(s => Math.abs(s.t - run.plan.touchdown) < 1e-12));
  finiteTree(run);
  assert.equal(sampleRun(run, -1), run.samples[0]);
  assert.equal(sampleRun(run, 100), run.samples.at(-1));
});

test('fixed policy only selects its declared 400 ms stepping duration', () => {
  const run = solve({ ...DEFAULT_CONFIG, policy: 'fixed', impulse: 18 });
  assert.equal(run.certificate, true);
  assert.equal(run.plan.kind, 'step');
  assert.equal(run.plan.duration, 0.4);
});

test('small push switches to stationary ankle capture only after the delay', () => {
  const run = solve({ ...DEFAULT_CONFIG, impulse: 4 });
  assert.equal(run.plan.kind, 'ankle');
  const afterDelay = run.samples.find(sample => sample.t === run.config.latency);
  assert.ok(afterDelay);
  assert.equal(afterDelay.phase, 'capture');
  assert.ok(Math.abs(afterDelay.cop - afterDelay.xi) < 1e-12);
  assert.ok(Math.abs(afterDelay.x - run.samples.find(sample => sample.t === run.config.latency - run.config.dt).x) < 0.001);
});

test('successful touchdown preserves CoM state and capture CoP equals touchdown capture point', () => {
  const impulse = 18;
  const run = solve({ ...DEFAULT_CONFIG, impulse });
  assert.equal(run.certificate, true);
  assert.equal(run.plan.kind, 'step');
  const contact = run.samples.find(sample => Math.abs(sample.t - run.plan.touchdown) < 1e-12);
  const omega = Math.sqrt(9.81 / run.config.height);
  assert.ok(contact);
  assert.ok(Math.abs(contact.cop - contact.xi) < 1e-12);
  assert.ok(contact.motorUtilization === 0);
  assert.ok(run.search.actuatorSamples >= 401);
  assert.ok(run.plan.utilization <= 1);
  let densePeak = 0;
  for (let i = 0; i <= 2000; i++) {
    densePeak = Math.max(densePeak, swingAt(run.config, Math.abs(run.plan.position), run.plan.duration,
      run.plan.duration * i / 2000).utilization);
  }
  assert.ok(densePeak <= 1);
  assert.ok(Math.abs(densePeak - run.plan.utilization) < 1e-9);
  const stateAtDelay = flow(0, impulse / run.config.mass, 0, run.config.latency, omega);
  const beforeTouch = flow(stateAtDelay.x, stateAtDelay.v,
    run.config.ankleTorque / (run.config.mass * 9.81), run.plan.duration - 1e-9, omega);
  assert.ok(Math.abs(beforeTouch.x - contact.x) < 2e-9);
  assert.ok(Math.abs(beforeTouch.v - contact.v) < 2e-9);
});

test('time lookup returns the last ledger sample not later than requested', () => {
  const run = solve({ ...DEFAULT_CONFIG, impulse: 0, dt: 0.013 });
  assert.equal(sampleRun(run, 0.021), run.samples.findLast(s => s.t <= 0.021));
});
