import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_CONFIG, motorAvailable, swingAt } from '../src/core/model.mjs';

test('motorAvailable is symmetric speed-dependent output torque', () => {
  const config = { ...DEFAULT_CONFIG };
  assert.equal(motorAvailable(config, 0), config.efficiency * config.gearRatio * config.motorStall);
  assert.equal(motorAvailable(config, -5), motorAvailable(config, 5));
  assert.equal(motorAvailable(config, config.motorNoLoad / config.gearRatio), 0);
  assert.equal(motorAvailable(config, 1000), 0);
});

test('motor speed envelope reproduces the synthetic gearing trade-off fixture', () => {
  const limits = { ...DEFAULT_CONFIG, motorStall: 2, motorNoLoad: 100, efficiency: 0.85 };
  const values = [5, 10, 15, 20].map(gearRatio =>
    motorAvailable({ ...limits, gearRatio }, 5));
  assert.deepEqual(values, [6.375, 8.5, 6.375, 0]);
});

test('swingAt follows quintic endpoint conditions and reports finite actuator demand', () => {
  const config = { ...DEFAULT_CONFIG };
  const start = swingAt(config, 0.4, 0.4, 0);
  const middle = swingAt(config, 0.4, 0.4, 0.2);
  const end = swingAt(config, 0.4, 0.4, 0.4);
  assert.deepEqual({ q: start.q, qd: start.qd, qdd: start.qdd }, { q: 0, qd: 0, qdd: 0 });
  assert.deepEqual({ q: end.q, qd: end.qd, qdd: end.qdd }, { q: 0.4 / config.swingRadius, qd: 0, qdd: 0 });
  assert.ok(middle.utilization >= 0 && Number.isFinite(middle.utilization));
  const mirrored = swingAt(config, -0.4, 0.4, 0.2);
  assert.equal(mirrored.q, -middle.q);
  assert.equal(mirrored.qd, -middle.qd);
  assert.ok(Math.abs(mirrored.demand + middle.demand) < 1e-12);
  assert.equal(mirrored.available, middle.available);
  assert.equal(mirrored.utilization, middle.utilization);
  for (const value of Object.values(middle)) assert.ok(Number.isFinite(value), `${value}`);
  assert.throws(() => swingAt(config, Number.MAX_VALUE, 0.4, 0.2), /finite/i);
});
