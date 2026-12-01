import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_CONFIG, findRepair } from '../src/core/model.mjs';

test('gear repair enumerates declared integer family and returns evaluator-verified nearest success', () => {
  const result = findRepair(DEFAULT_CONFIG, { kind: 'gear' });
  assert.equal(result.kind, 'gear');
  assert.equal(result.found, true);
  assert.equal(result.config.gearRatio, 15);
  assert.equal(result.run.certificate, true);
  assert.equal(result.run.config.impulse, DEFAULT_CONFIG.impulse);
  assert.deepEqual(result.changed, [{ field: 'gearRatio', before: 12, after: 15 }]);
  assert.ok(result.search.evaluated > 1);
  assert.ok(result.search.attempts.some(attempt => attempt.candidate === 14 && !attempt.found));
  assert.ok(result.search.attempts.at(-1).found);
});

test('latency repair walks 5 ms candidates and reruns the unchanged impulse', () => {
  const result = findRepair(DEFAULT_CONFIG, { kind: 'latency' });
  assert.equal(result.found, true);
  assert.equal(result.config.latency, 0.055);
  assert.equal(result.config.impulse, DEFAULT_CONFIG.impulse);
  assert.equal(result.run.certificate, true);
  assert.deepEqual(result.changed, [{ field: 'latency', before: 0.07, after: 0.055 }]);
  assert.deepEqual(result.search.attempts.map(attempt => attempt.candidate), [0.065, 0.06, 0.055]);
});

test('repair to identical design succeeds trivially without exploring a candidate family', () => {
  const result = findRepair({ ...DEFAULT_CONFIG, impulse: 4 }, { kind: 'gear' });
  assert.equal(result.found, true);
  assert.equal(result.config.gearRatio, DEFAULT_CONFIG.gearRatio);
  assert.deepEqual(result.changed, []);
  assert.equal(result.search.evaluated, 0);
});
