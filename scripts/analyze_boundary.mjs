import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { DEFAULT_CONFIG, MODEL_VERSION, solve } from '../src/core/model.mjs';

const ROOT = resolve(import.meta.dirname, '..');
const GEAR_RATIOS = [8, 10, 12, 13, 14, 15, 16, 18, 20, 22, 24];
const LATENCIES = [0.03, 0.04, 0.05, 0.06, 0.07, 0.08, 0.09, 0.10, 0.11];
const BASE_GRID = { timeStep: 0.005, positionStep: 0.005, actuatorSamples: 401 };
const FINE_GRID = { timeStep: 0.0025, positionStep: 0.0025, actuatorSamples: 451 };

function inferLimitingConstraint(run) {
  if (run.certificate && run.status === 'captured') return 'none';
  const eventConstraint = (run.events ?? [])
    .map((event) => event.constraint)
    .find((value) => typeof value === 'string' && value.length > 0);
  const s = run.summary ?? {};
  // Check whether actuator/reach/friction/capture is the tightest reported bottleneck
  if (Number.isFinite(s.minFrictionMargin) && s.minFrictionMargin <= 1e-6 && eventConstraint === 'friction') {
    if (Number.isFinite(s.captureMargin) && s.captureMargin < 0) return 'actuator+capture->friction';
    return 'friction';
  }
  if (eventConstraint) return eventConstraint;
  if (Number.isFinite(s.captureMargin) && s.captureMargin < 0) return 'capture';
  if (Number.isFinite(s.peakMotorUtilization) && s.peakMotorUtilization >= 1 - 1e-6) return 'actuator';
  if (Number.isFinite(s.minReachMargin) && s.minReachMargin <= 1e-6) return 'reach';
  return 'unknown';
}

function compactRun(run) {
  return {
    id: run.id,
    status: run.status,
    certificate: run.certificate,
    settled: run.settled,
    terminalTime: run.terminalTime,
    plan: run.plan,
    summary: run.summary,
    search: run.search,
    limitingConstraint: inferLimitingConstraint(run),
  };
}

const cells = [];
const matrix = new Map();

for (let gi = 0; gi < GEAR_RATIOS.length; gi++) {
  for (let li = 0; li < LATENCIES.length; li++) {
    const gearRatio = GEAR_RATIOS[gi];
    const latency = LATENCIES[li];
    const config = { ...DEFAULT_CONFIG, gearRatio, latency };
    const run = solve(config, BASE_GRID);
    const cell = {
      gi,
      li,
      gearRatio,
      latency,
      isBaseline: gearRatio === 12 && Math.abs(latency - 0.07) < 1e-9,
      isRepair: gearRatio === 15 && Math.abs(latency - 0.07) < 1e-9,
      base: compactRun(run),
      fine: null,
      boundary: false,
      outcomeChanged: false,
    };
    cells.push(cell);
    matrix.set(`${gi}:${li}`, cell);
  }
}

for (const cell of cells) {
  const neighbors = [
    matrix.get(`${cell.gi - 1}:${cell.li}`),
    matrix.get(`${cell.gi + 1}:${cell.li}`),
    matrix.get(`${cell.gi}:${cell.li - 1}`),
    matrix.get(`${cell.gi}:${cell.li + 1}`),
  ].filter(Boolean);
  const isEdgeOfCert = neighbors.some((n) => n.base.certificate !== cell.base.certificate);
  if (isEdgeOfCert || cell.isBaseline || cell.isRepair) {
    cell.boundary = true;
    const fineRun = solve({ ...DEFAULT_CONFIG, gearRatio: cell.gearRatio, latency: cell.latency }, FINE_GRID);
    cell.fine = compactRun(fineRun);
    cell.outcomeChanged = cell.fine.certificate !== cell.base.certificate || cell.fine.status !== cell.base.status;
  }
}

const changedCells = cells.filter((c) => c.outcomeChanged);
const boundaryCells = cells.filter((c) => c.boundary);
const certifiedCount = cells.filter((c) => c.base.certificate).length;

const payload = {
  schemaVersion: 'fallline-heatmap-1',
  modelVersion: MODEL_VERSION,
  challengeImpulse: DEFAULT_CONFIG.impulse,
  baseline: { gearRatio: 12, latency: 0.07 },
  repair: { gearRatio: 15, latency: 0.07 },
  baseGrid: BASE_GRID,
  fineGrid: FINE_GRID,
  gearRatios: GEAR_RATIOS,
  latencies: LATENCIES,
  counts: {
    totalCells: cells.length,
    certifiedBase: certifiedCount,
    boundaryRechecked: boundaryCells.length,
    outcomeChangedOnFineGrid: changedCells.length,
  },
  cells,
};

await writeFile(resolve(ROOT, 'reports/boundary-sensitivity.json'), `${JSON.stringify(payload, null, 2)}\n`);
await writeFile(resolve(ROOT, 'src/evaluation/challenge-heatmap.json'), `${JSON.stringify(payload)}\n`);

console.log(JSON.stringify({
  modelVersion: MODEL_VERSION,
  totalCells: cells.length,
  certifiedBase: certifiedCount,
  boundaryRechecked: boundaryCells.length,
  outcomeChangedOnFineGrid: changedCells.length,
  changed: changedCells.map((c) => ({
    gearRatio: c.gearRatio,
    latency: c.latency,
    baseCert: c.base.certificate,
    fineCert: c.fine.certificate,
    baseCap: c.base.plan?.capacity,
    fineCap: c.fine.plan?.capacity,
    constraint: c.fine.limitingConstraint,
  })),
}, null, 2));
