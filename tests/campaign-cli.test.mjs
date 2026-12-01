import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  runBenchmark,
} from '../scripts/benchmark.mjs';
import { createCampaignManifest } from '../src/evaluation/campaign.mjs';

function makeCore() {
  const solve = (config) => ({
    id: `fixture-${config.policy}-${config.impulse}`,
    modelVersion: 'fixture-model',
    config,
    status: 'captured',
    certificate: true,
    settled: true,
    terminalTime: 1,
    plan: { kind: config.policy === 'ankle' ? 'ankle' : 'step', duration: 0.4, position: 0.1, touchdown: 0.4, utilization: 0.5, capacity: 15 },
    ideal: { instantBound: 20, ankleBound: 8 },
    summary: { captureMargin: 0.1, peakMotorUtilization: 0.5, minFrictionMargin: 0.2, minReachMargin: 0.1 },
    search: { timeStep: config.dt, positionStep: 0.005, actuatorSamples: 81 },
    events: [],
  });
  return {
    solve,
    searchEnvelope: () => ({ frontier: [{ duration: 0.4, position: 0.1, capacity: 15, utilization: 0.5 }], best: { duration: 0.4, position: 0.1, capacity: 15, utilization: 0.5 }, meta: { timeStep: 0.005 } }),
    findRepair: (_config, { kind }) => ({ kind, found: false, config: null, run: null, changed: [], search: { domain: [], cost: null, resolution: null, evaluated: 2, attempts: [{ candidate: 11, outcome: 'no-certificate' }] } }),
  };
}

test('benchmark writes deterministic JSON and CSV to explicit locations', async () => {
  const parent = await mkdtemp(join(tmpdir(), 'fallline-campaign-test-'));
  const jsonPath = join(parent, 'reports', 'benchmark.json');
  const csvPath = join(parent, 'reports', 'campaign.csv');
  try {
    const manifest = createCampaignManifest({ impulses: [0], gearRatios: [12], latencies: [0.07] });
    const result = await runBenchmark({ core: makeCore(), manifest, jsonPath, csvPath });
    const json = await readFile(jsonPath, 'utf8');
    const csv = await readFile(csvPath, 'utf8');
    await runBenchmark({ core: makeCore(), manifest, jsonPath, csvPath });
    assert.equal(await readFile(jsonPath, 'utf8'), json);
    assert.equal(await readFile(csvPath, 'utf8'), csv);
    assert.equal(result.report.execution.status, 'complete');
    assert.equal(JSON.parse(json).counts.retainedRows, 3);
    assert.equal(csv.trimEnd().split('\n').length, 4);
    assert.equal(result.paths.jsonPath, jsonPath);
    assert.match(json, /synthetic/i);
  } finally {
    await rm(parent, { recursive: true, force: true });
  }
});
