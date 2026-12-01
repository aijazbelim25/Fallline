import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_CONFIG, searchEnvelope } from '../src/core/model.mjs';

test('envelope is bounded, reports grid counts, and includes a non-cell maxStep edge', () => {
  const config = { ...DEFAULT_CONFIG, maxStep: 0.637 };
  const envelope = searchEnvelope(config, { timeStep: 0.1, positionStep: 0.1, actuatorSamples: 81 });
  assert.ok(envelope.best);
  assert.ok(envelope.frontier.some(row => Math.abs(row.duration - 0.65) < 1e-12));
  assert.equal(envelope.meta.timeStep, 0.1);
  assert.equal(envelope.meta.positionStep, 0.1);
  assert.equal(envelope.meta.actuatorSamples, 81);
  assert.ok(envelope.meta.positionCount > 0);
  assert.ok(envelope.frontier.every(row => Number.isFinite(row.capacity) && row.utilization <= 1));
  assert.ok(envelope.frontier.some(row => Math.abs(row.position - 0.637) < 1e-12));
});

test('frontier reflects gear speed/inertia tradeoff and bounded task workloads reject', () => {
  const standard = searchEnvelope(DEFAULT_CONFIG, { timeStep: 0.02, positionStep: 0.02, actuatorSamples: 81 });
  const geared = searchEnvelope({ ...DEFAULT_CONFIG, gearRatio: 20 }, { timeStep: 0.02, positionStep: 0.02, actuatorSamples: 81 });
  assert.ok(standard.best.capacity > 0);
  assert.notEqual(standard.best.capacity, geared.best.capacity);
  assert.throws(() => searchEnvelope(DEFAULT_CONFIG, { actuatorSamples: 1 }), /actuatorSamples/i);
});
