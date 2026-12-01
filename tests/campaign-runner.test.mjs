import test from 'node:test';
import assert from 'node:assert/strict';
import {
  selectMatchedCase,
  executeCampaign,
  runInterventions,
  runSensitivity,
} from '../scripts/evaluate.mjs';
import { createCampaignManifest } from '../src/evaluation/campaign.mjs';

function fakeRun(config) {
  return {
    id: `run-${config.policy}-${config.impulse}`,
    modelVersion: 'fake-core-1',
    config,
    status: config.impulse === 0 ? 'captured' : 'no-certificate',
    certificate: config.impulse === 0,
    settled: config.impulse === 0,
    terminalTime: 1,
    plan: { kind: config.policy === 'ankle' ? 'ankle' : 'step', duration: 0.4, position: 0.2, capacity: 20, utilization: 0.8 },
    ideal: { instantBound: 30, ankleBound: 9 },
    summary: { captureMargin: config.impulse === 0 ? 1 : -1, peakMotorUtilization: 0.8, minFrictionMargin: 0.1, minReachMargin: 0.1 },
    search: { timeStep: 0.005, positionStep: 0.005, actuatorSamples: 81 },
    events: [],
  };
}

function fakeCore() {
  const calls = { solve: [], searchEnvelope: [], findRepair: [] };
  return {
    calls,
    solve(config) { calls.solve.push(config); return fakeRun(config); },
    searchEnvelope(config, options) { calls.searchEnvelope.push({ config, options }); return { frontier: [], best: { duration: 0.4, position: 0.2, capacity: 20, utilization: 0.8 }, meta: { timeStep: options?.timeStep ?? 0.005 } }; },
    findRepair(config, options) {
      calls.findRepair.push({ config, options });
      return { kind: options.kind, found: false, config: null, run: null, changed: [], search: { domain: [], cost: null, resolution: null, evaluated: 1, attempts: [{ candidate: config.gearRatio, outcome: 'no-certificate' }] } };
    },
  };
}

test('matched selector chooses the nominal positive impulse case', () => {
  const manifest = createCampaignManifest();
  const selected = selectMatchedCase(manifest);
  assert.equal(selected.config.impulse, 23.2);
  assert.equal(selected.config.gearRatio, 12);
  assert.equal(selected.config.latency, 0.07);
});

test('campaign executor calls solve for each policy and envelope for search', async () => {
  const manifest = createCampaignManifest({ impulses: [0], gearRatios: [12], latencies: [0.07] });
  const core = fakeCore();
  const result = await executeCampaign({ manifest, core });
  assert.equal(result.rows.length, 3);
  assert.equal(core.calls.solve.length, 3);
  assert.equal(core.calls.searchEnvelope.length, 1);
  assert.equal(result.rows.filter((row) => row.outcome === 'captured').length, 3);
  assert.equal(result.rows[2].diagnostics.searchEnvelope.best.capacity, 20);
});

test('intervention evidence preserves both kinds and ordered attempts', async () => {
  const manifest = createCampaignManifest({ impulses: [12], gearRatios: [12], latencies: [0.07] });
  const core = fakeCore();
  const evidence = await runInterventions({ manifest, core });
  assert.equal(evidence.selectedCaseId, manifest.cases[0].id);
  assert.deepEqual(evidence.kinds, ['gear', 'latency']);
  assert.equal(evidence.gear.search.attempts.length, 1);
  assert.equal(core.calls.findRepair.length, 2);
  assert.equal(evidence.gearFrontier.points.length, 1);
  assert.equal(evidence.gearFrontier.points[0].gearRatio, 12);
  assert.equal(core.calls.searchEnvelope.length, 1);
});

test('campaign execution retains a model-invalid row when a core policy throws', async () => {
  const manifest = createCampaignManifest({ impulses: [0], gearRatios: [12], latencies: [0.07] });
  const core = fakeCore();
  const solve = core.solve.bind(core);
  core.solve = (config) => {
    if (config.policy === 'fixed') throw new RangeError('fixture rejected policy configuration');
    return solve(config);
  };
  const result = await executeCampaign({ manifest, core });
  assert.equal(result.rows.length, 3);
  const retained = result.rows.find((row) => row.policy === 'fixed');
  assert.equal(retained.outcome, 'model-invalid');
  assert.equal(retained.certificate, false);
  assert.match(retained.diagnostics.solveError, /fixture rejected/);
});

test('report remains partial with completed campaign rows when repair action throws', async () => {
  const manifest = createCampaignManifest({ impulses: [0], gearRatios: [12], latencies: [0.07] });
  const core = fakeCore();
  core.findRepair = () => { throw new Error('repair unavailable'); };
  const { runEvaluation } = await import('../scripts/evaluate.mjs');
  const report = await runEvaluation({ manifest, core });
  assert.equal(report.execution.status, 'partial');
  assert.equal(report.counts.retainedRows, 3);
  assert.equal(report.execution.errors.length, 1);
  assert.equal(report.interventions.status, 'not-run');
});

test('sensitivity is predeclared and contains finer grid plus signed perturbations', async () => {
  const manifest = createCampaignManifest({ impulses: [12], gearRatios: [12], latencies: [0.07] });
  const core = fakeCore();
  const sensitivity = await runSensitivity({ manifest, core });
  assert.equal(sensitivity.declaration, 'predeclared');
  assert.deepEqual(sensitivity.checks.map((check) => check.id), ['finer-grid', 'impulse-minus-0.5', 'impulse-plus-0.5']);
  assert.equal(core.calls.searchEnvelope.length, 3);
});
