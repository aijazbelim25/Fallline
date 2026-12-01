import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createCampaignManifest,
  reduceCampaign,
  toCampaignCsv,
  canonicalJson,
} from '../src/evaluation/campaign.mjs';

const makeRow = ({ caseId, policy, gearRatio = 12, latency = 0.07, impulse = 20, outcome = 'captured', certificate = true, capacity = 30, captureMargin = 0.01 }) => ({
  caseId,
  policy,
  modelVersion: 'fixture-1',
  config: { mass: 32, impulse, gearRatio, latency },
  outcome,
  certificate,
  settled: certificate,
  terminalTime: 1.25,
  plan: { kind: 'step', duration: 0.4, position: 0.2, capacity, utilization: 0.8 },
  ideal: { instantBound: 31, ankleBound: 9 },
  summary: { captureMargin, peakMotorUtilization: 0.8, minFrictionMargin: 0.1, minReachMargin: 0.02 },
  search: { timeStep: 0.005, positionStep: 0.005, actuatorSamples: 81 },
});

test('default manifest is bounded, factorial, signed and reproducible', () => {
  const first = createCampaignManifest();
  const second = createCampaignManifest();
  assert.equal(first.cases.length, 210);
  assert.deepEqual(first, second);
  assert.equal(new Set(first.cases.map((item) => item.id)).size, 210);
  assert.deepEqual([...new Set(first.cases.map((item) => item.config.impulse))].sort((a, b) => a - b), [-35, -23.2, -12, 0, 12, 23.2, 35]);
  assert.deepEqual([...new Set(first.cases.map((item) => item.config.gearRatio))].sort((a, b) => a - b), [8, 12, 16, 20, 24]);
  assert.deepEqual([...new Set(first.cases.map((item) => item.config.latency))].sort((a, b) => a - b), [0.03, 0.05, 0.07, 0.09, 0.11, 0.13]);
  assert.deepEqual(first.definition.policies.map((item) => item.id), ['ankle', 'fixed', 'search']);
  assert.equal(first.definition.metrics.capacity.field, 'plan.capacity');
  assert.equal(first.definition.metrics.capacity.units, 'N·s');
});

test('capacity metadata distinguishes reported lower bounds from maximum-capacity gains', () => {
  const metrics = createCampaignManifest().definition.metrics;
  assert.equal(metrics.capacity.aggregationInterpretation, 'reported-plan-values-not-maxima');
  assert.match(metrics.capacity.definition, /certified step.*lower bound/i);
  assert.equal(metrics.pairedCapacityGain.interpretation, 'reported-value-delta-not-maximum-capacity-gain');
  assert.match(metrics.pairedCapacityGain.limitation, /different.*semantics|mixed.*semantics/i);
});

test('small manifest retains a quiet case and declares synthetic scope', () => {
  const manifest = createCampaignManifest({ impulses: [-2, 0, 2], gearRatios: [12], latencies: [0.07] });
  assert.equal(manifest.cases.length, 3);
  assert.equal(manifest.cases.find((item) => item.config.impulse === 0).label, 'quiet');
  assert.match(manifest.definition.scope, /synthetic/i);
  assert.match(manifest.definition.scope, /hardware/i);
});

test('reducer keeps policy denominators separate and reports paired capacity denominators', () => {
  const rows = [
    makeRow({ caseId: 'a', policy: 'ankle', capacity: 10 }),
    makeRow({ caseId: 'a', policy: 'fixed', capacity: 14 }),
    makeRow({ caseId: 'a', policy: 'search', capacity: 20 }),
    makeRow({ caseId: 'b', policy: 'ankle', capacity: 8, outcome: 'no-certificate', certificate: false }),
    makeRow({ caseId: 'b', policy: 'fixed', capacity: null, outcome: 'no-certificate', certificate: false }),
    makeRow({ caseId: 'b', policy: 'search', capacity: 12, outcome: 'no-certificate', certificate: false }),
    makeRow({ caseId: 'c', policy: 'ankle', capacity: 9 }),
    makeRow({ caseId: 'c', policy: 'fixed', capacity: 13 }),
  ];
  const reduced = reduceCampaign(rows);
  assert.equal(reduced.rowCount, 8);
  assert.deepEqual(reduced.byPolicy.map(({ policy, rows, certificates, failures }) => ({ policy, rows, certificates, failures })), [
    { policy: 'ankle', rows: 3, certificates: 2, failures: 1 },
    { policy: 'fixed', rows: 3, certificates: 2, failures: 1 },
    { policy: 'search', rows: 2, certificates: 1, failures: 1 },
  ]);
  const vsAnkle = reduced.capacityGain.find((item) => item.policy === 'search' && item.baseline === 'ankle');
  assert.equal(vsAnkle.pairedDenominator, 2);
  assert.equal(vsAnkle.meanAbsoluteGain, 7);
  assert.equal(reduced.byPolicy.find((item) => item.policy === 'search').certificateRate, 0.5);
});

test('CSV retains failed rows and escapes fields deterministically', () => {
  const rows = [makeRow({ caseId: 'quiet, "A"', policy: 'search', outcome: 'no-certificate', certificate: false, capacity: null, captureMargin: null })];
  const csv = toCampaignCsv(rows);
  const lines = csv.trimEnd().split('\n');
  assert.equal(lines.length, 2);
  assert.match(lines[0], /caseId.*policy/);
  assert.match(lines[1], /^"quiet, ""A""",/);
  assert.match(lines[1], /,search,no-certificate,false,/);
  assert.equal(lines[1].match(/(?:^|,)(?:"(?:[^"]|"")*"|[^,]*)/g).length, lines[0].split(',').length);
});

test('canonical JSON sorts object keys and normalizes non-finite measurements', () => {
  assert.equal(canonicalJson({ z: Number.NaN, a: { y: 2, x: Infinity } }), '{\n  "a": {\n    "x": null,\n    "y": 2\n  },\n  "z": null\n}\n');
});

test('reducer rejects duplicate policy rows and unknown numeric values are not silently counted', () => {
  const row = makeRow({ caseId: 'dup', policy: 'ankle' });
  assert.throws(() => reduceCampaign([row, { ...row }]), /duplicate/i);
  assert.throws(() => reduceCampaign([{ ...row, summary: { ...row.summary, minReachMargin: 'unknown' } }]), /finite|number/i);
});
