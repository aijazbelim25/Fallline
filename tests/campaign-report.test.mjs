import test from 'node:test';
import assert from 'node:assert/strict';
import {
  makeCampaignRow,
  summarizeDesignCapacity,
  buildCampaignReport,
} from '../src/evaluation/report.mjs';
import { createCampaignManifest } from '../src/evaluation/campaign.mjs';

const run = (overrides = {}) => ({
  id: 'run-id',
  modelVersion: 'fallline-test-1',
  config: { mass: 32, impulse: 12, gearRatio: 12, latency: 0.07, policy: 'search' },
  status: 'captured',
  certificate: true,
  settled: false,
  terminalTime: 1.2,
  plan: { kind: 'step', duration: 0.4, position: 0.2, touchdown: 0.4, utilization: 0.8, capacity: 22 },
  ideal: { instantBound: 31, ankleBound: 9 },
  summary: { captureMargin: 0.01, peakMotorUtilization: 0.8, minFrictionMargin: 0.1, minReachMargin: 0.02 },
  search: { timeStep: 0.005, positionStep: 0.005, actuatorSamples: 81 },
  events: [],
  ...overrides,
});

test('row adapter retains outcome, certificate, margins and model identity', () => {
  const manifest = createCampaignManifest({ impulses: [12], gearRatios: [12], latencies: [0.07] });
  const row = makeCampaignRow(manifest.cases[0], { id: 'search', policy: 'search' }, run());
  assert.equal(row.caseId, manifest.cases[0].id);
  assert.equal(row.outcome, 'captured');
  assert.equal(row.certificate, true);
  assert.equal(row.model.version, 'fallline-test-1');
  assert.deepEqual(row.margins, { capture: 0.01, friction: 0.1, reach: 0.02 });
});

test('design summary keeps gear and latency capacities separated', () => {
  const manifest = createCampaignManifest({ impulses: [12], gearRatios: [8, 12], latencies: [0.05, 0.07] });
  const rows = manifest.cases.map((item, index) => makeCampaignRow(item, { id: 'search', policy: 'search' }, run({
    config: { ...run().config, impulse: item.config.impulse, gearRatio: item.config.gearRatio, latency: item.config.latency },
    plan: { ...run().plan, capacity: index + 10 },
  })));
  const summary = summarizeDesignCapacity(rows);
  assert.equal(summary.length, 4);
  assert.deepEqual(summary[0], { gearRatio: 8, latency: 0.05, policy: 'search', rows: 1, certificates: 1, finiteCapacityRows: 1, meanCapacity: 10 });
  assert.deepEqual(summary.at(-1), { gearRatio: 12, latency: 0.07, policy: 'search', rows: 1, certificates: 1, finiteCapacityRows: 1, meanCapacity: 13 });
});

test('report includes declared counts and selected intervention/sensitivity sections', () => {
  const manifest = createCampaignManifest({ impulses: [0], gearRatios: [12], latencies: [0.07] });
  const row = makeCampaignRow(manifest.cases[0], { id: 'ankle', policy: 'ankle' }, run({ config: { ...run().config, impulse: 0, policy: 'ankle' }, certificate: false, status: 'no-certificate', plan: { ...run().plan, capacity: 9 } }));
  const report = buildCampaignReport({
    manifest,
    rows: [row],
    execution: { status: 'complete', commands: { solve: true, searchEnvelope: true, findRepair: true } },
    interventions: { selectedCaseId: manifest.cases[0].id, gear: { found: false }, latency: { found: false } },
    sensitivity: { declaration: 'predeclared', checks: [] },
  });
  assert.equal(report.counts.manifestCases, 1);
  assert.equal(report.counts.retainedRows, 1);
  assert.equal(report.execution.commands.findRepair, true);
  assert.equal(report.interventions.selectedCaseId, manifest.cases[0].id);
  assert.equal(report.sensitivity.declaration, 'predeclared');
  assert.equal(report.capacityByDesign[0].gearRatio, 12);
});
