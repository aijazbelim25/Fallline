import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_CONFIG, MODEL_VERSION, flow, validateConfig } from '../src/core/model.mjs';

const close = (actual, expected, tolerance = 1e-10) => {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} != ${expected}`);
};

test('model contract exposes a normalized flat default and rejects invalid configs', () => {
  const config = validateConfig({});
  assert.equal(typeof MODEL_VERSION, 'string');
  assert.equal(config.mass, 32);
  assert.equal(config.policy, 'search');
  assert.deepEqual(config, { ...DEFAULT_CONFIG });
  assert.throws(() => validateConfig({ mass: NaN }), /mass.*finite/i);
  assert.throws(() => validateConfig({ policy: 'learned' }), /policy/i);
  assert.throws(() => validateConfig({ unmodeled: 1 }), /unknown/i);
  assert.throws(() => validateConfig({ height: 0 }), /height/i);
  assert.throws(() => validateConfig({ dt: 0.0001, horizon: 30 }), /workload/i);
});

test('flow is the exact constant-CoP LIPM transition and composes', () => {
  const omega = Math.sqrt(9.81 / 0.8);
  const result = flow(0.1, 0.2, 0.02, 0.3, omega);
  close(result.x, 0.2200187903470961);
  close(result.v, 0.6723928695205764);
  const full = flow(0.1, 0.2, 0.02, 0.3, omega);
  const first = flow(0.1, 0.2, 0.02, 0.11, omega);
  const split = flow(first.x, first.v, 0.02, 0.19, omega);
  close(full.x, split.x);
  close(full.v, split.v);
  const equilibrium = flow(0.02, 0, 0.02, 0.3, omega);
  close(equilibrium.x, 0.02);
  close(equilibrium.v, 0);
  assert.throws(() => flow(0, 0, 0, 1e308, omega), /finite/i);
});
