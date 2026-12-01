import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_CONFIG, solve } from '../src/core/model.mjs';

test('fixed-grid candidate is evaluated when guard-probed capacity underestimates its impulse', () => {
  const config = {
    ...DEFAULT_CONFIG,
    policy: 'fixed',
    maxStep: 0.005,
    footHalf: 0.002,
    ankleTorque: 0.31392,
    terminalMargin: 0.0005,
    friction: 3,
    legLength: Math.sqrt(0.72 ** 2 + 0.00275 ** 2),
    impulse: 0.1742680400813072,
  };

  const run = solve(config);

  assert.equal(run.status, 'captured');
  assert.equal(run.certificate, true);
  assert.equal(run.plan.kind, 'step');
  assert.equal(run.plan.duration, 0.4);
  assert.equal(run.plan.position, 0.005);
  assert.ok(run.search.planCandidates > 0);
});

test('guard scan catches the friction crossing on either side of the latency switch', () => {
  const expected = 0.06519741934904359;
  for (const impulse of [28, -28]) {
    const run = solve({ ...DEFAULT_CONFIG, impulse, friction: 0.08 });
    const guardEvent = run.events.find(event => event.type === 'model-invalid');

    assert.ok(guardEvent);
    assert.ok(Math.abs(run.terminalTime - expected) < 1e-9, `${impulse}: ${run.terminalTime}`);
    assert.equal(guardEvent.t, run.terminalTime);
    assert.ok(Math.abs(run.samples.at(-1).frictionMargin) < 1e-9);
  }
});

test('short replay horizon cannot certify a step before touchdown is replayed', () => {
  const run = solve({ ...DEFAULT_CONFIG, impulse: 18, horizon: 0.2 });

  assert.equal(run.config.horizon, 0.2);
  assert.equal(run.terminalTime, 0.2);
  assert.equal(run.plan.touchdown, 0.31);
  assert.equal(run.certificate, false);
  assert.equal(run.status, 'no-certificate');
  assert.ok(!run.samples.some(sample => sample.t === run.plan.touchdown));
  assert.ok(!run.events.some(event => event.type === 'touchdown'));
  const pending = run.events.find(event => event.type === 'no-certificate');
  assert.ok(pending);
  assert.equal(pending.t, run.config.horizon);
  assert.match(pending.detail, /touchdown.*not replayed/i);
});
