import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  createCampaignManifest,
  stableCaseConfig,
} from '../src/evaluation/campaign.mjs';
import {
  buildCampaignReport,
  canonicalJson,
  makeCampaignRow,
  toCampaignCsv,
} from '../src/evaluation/report.mjs';

const ROOT = resolve(import.meta.dirname, '..');
const REPORT_PATH = resolve(ROOT, 'reports/benchmark.json');
const CSV_PATH = resolve(ROOT, 'reports/campaign.csv');
const SENSITIVITY_DELTA = 0.5;
const SENSITIVITY_GRID = Object.freeze({ timeStep: 0.0025, positionStep: 0.0025, actuatorSamples: 161 });
const NOMINAL = Object.freeze({ impulse: 23.2, gearRatio: 12, latency: 0.07 });

function sameNumber(left, right) {
  return Math.abs(left - right) < 1e-12;
}

/** Pick the predeclared nominal positive-impulse matched scenario. */
export function selectMatchedCase(manifest) {
  return manifest.cases.find((item) => sameNumber(item.config.impulse, NOMINAL.impulse)
    && sameNumber(item.config.gearRatio, NOMINAL.gearRatio)
    && sameNumber(item.config.latency, NOMINAL.latency)) ?? manifest.cases.find((item) => item.config.impulse !== 0) ?? manifest.cases[0] ?? null;
}

function defaultSearchOptions(config) {
  return { timeStep: config.dt, positionStep: 0.005, actuatorSamples: 81 };
}

/** Execute all matched cases and retain one result row per declared policy. */
export async function executeCampaign({ manifest = createCampaignManifest(), core }) {
  if (!core || typeof core.solve !== 'function' || typeof core.searchEnvelope !== 'function') throw new TypeError('core must export solve and searchEnvelope');
  const rows = [];
  for (const item of manifest.cases) {
    for (const policy of manifest.definition.policies) {
      const config = stableCaseConfig(item, policy);
      let run;
      let diagnostics = {};
      try {
        run = core.solve(config);
      } catch (error) {
        run = {
          id: null,
          modelVersion: 'unavailable',
          config,
          status: 'model-invalid',
          certificate: false,
          settled: false,
          terminalTime: null,
          plan: { kind: 'none', duration: null, position: null, touchdown: null, utilization: null, capacity: null },
          ideal: { instantBound: null, ankleBound: null },
          summary: { captureMargin: null, peakMotorUtilization: null, minFrictionMargin: null, minReachMargin: null },
          search: {},
          events: [],
        };
        diagnostics.solveError = String(error?.message ?? error);
      }
      if (policy.id === 'search' && run.status !== 'model-invalid') {
        try {
          diagnostics.searchEnvelope = core.searchEnvelope(config, defaultSearchOptions(config));
        } catch (error) {
          diagnostics.searchEnvelopeError = String(error?.message ?? error);
        }
      }
      rows.push(makeCampaignRow(item, policy, run, { diagnostics: Object.keys(diagnostics).length ? diagnostics : null }));
    }
  }
  return { rows };
}

function compactRepair(result) {
  return {
    kind: result?.kind ?? null,
    found: result?.found === true,
    config: result?.config ?? null,
    changed: result?.changed ?? [],
    search: result?.search ?? null,
    run: result?.run ? {
      id: result.run.id ?? null,
      modelVersion: result.run.modelVersion ?? null,
      status: result.run.status ?? null,
      certificate: result.run.certificate === true,
      settled: result.run.settled === true,
      plan: result.run.plan ?? null,
      summary: result.run.summary ?? null,
    } : null,
  };
}

/** Run nearest gear and latency repairs for the same selected impulse. */
export async function runInterventions({ manifest = createCampaignManifest(), core, selectedCase = selectMatchedCase(manifest) }) {
  if (!selectedCase) return { selectedCaseId: null, kinds: ['gear', 'latency'], gear: null, latency: null };
  if (!core || typeof core.findRepair !== 'function') throw new TypeError('core must export findRepair');
  const config = { ...selectedCase.config, policy: 'search' };
  const gear = compactRepair(core.findRepair(config, { kind: 'gear' }));
  const latency = compactRepair(core.findRepair(config, { kind: 'latency' }));
  const gearRatios = manifest.definition.dimensions.gearRatios;
  const points = gearRatios.map((gearRatio) => {
    const frontierConfig = { ...config, gearRatio };
    const envelope = core.searchEnvelope(frontierConfig, defaultSearchOptions(frontierConfig));
    return { gearRatio, best: envelope?.best ?? null, frontier: envelope?.frontier ?? [], meta: envelope?.meta ?? null };
  });
  return {
    selectedCaseId: selectedCase.id,
    matchedImpulse: config.impulse,
    kinds: ['gear', 'latency'],
    gear,
    latency,
    gearFrontier: { method: 'bounded searchEnvelope at fixed selected impulse and latency', points },
  };
}

/** Predeclared numerical-resolution and local signed impulse perturbation checks. */
export async function runSensitivity({ manifest = createCampaignManifest(), core, selectedCase = selectMatchedCase(manifest) }) {
  if (!selectedCase) return { declaration: 'predeclared', selectedCaseId: null, checks: [] };
  if (!core || typeof core.searchEnvelope !== 'function') throw new TypeError('core must export searchEnvelope');
  const baseConfig = { ...selectedCase.config, policy: 'search' };
  const checks = [];
  const finer = core.searchEnvelope(baseConfig, { ...defaultSearchOptions(baseConfig), ...SENSITIVITY_GRID });
  checks.push({
    id: 'finer-grid',
    perturbation: SENSITIVITY_GRID,
    best: finer?.best ?? null,
    meta: finer?.meta ?? null,
  });
  for (const [id, delta] of [['impulse-minus-0.5', -SENSITIVITY_DELTA], ['impulse-plus-0.5', SENSITIVITY_DELTA]]) {
    const config = { ...baseConfig, impulse: baseConfig.impulse + delta };
    const envelope = core.searchEnvelope(config, defaultSearchOptions(config));
    checks.push({ id, perturbation: { impulseDelta: delta, impulse: config.impulse }, best: envelope?.best ?? null, meta: envelope?.meta ?? null });
  }
  return { declaration: 'predeclared', selectedCaseId: selectedCase.id, checks };
}

function blockedReport(manifest, error) {
  return buildCampaignReport({
    manifest,
    rows: [],
    edgeResults: [],
    execution: {
      status: 'blocked',
      error: String(error?.message ?? error),
      commands: { solve: false, searchEnvelope: false, findRepair: false },
    },
    interventions: { selectedCaseId: selectMatchedCase(manifest)?.id ?? null, kinds: ['gear', 'latency'], gear: null, latency: null, status: 'not-run' },
    sensitivity: { declaration: 'predeclared', selectedCaseId: selectMatchedCase(manifest)?.id ?? null, checks: [], status: 'not-run' },
  });
}

async function runEdgeCases(manifest, core) {
  const rows = [];
  for (const item of manifest.edgeCases) {
    for (const policy of manifest.definition.policies) {
      const config = stableCaseConfig(item, policy);
      try {
        const run = core.solve(config);
        rows.push({
          caseId: item.id,
          scenario: item.scenario,
          policy: policy.id,
          outcome: run.status === 'captured' && run.certificate ? 'captured' : run.status === 'model-invalid' ? 'model-invalid' : 'no-certificate',
          certificate: run.certificate === true,
          status: run.status,
          modelVersion: run.modelVersion ?? null,
          margins: {
            capture: run.summary?.captureMargin ?? null,
            friction: run.summary?.minFrictionMargin ?? null,
            reach: run.summary?.minReachMargin ?? null,
          },
          plan: run.plan ?? null,
        });
      } catch (error) {
        rows.push({ caseId: item.id, scenario: item.scenario, policy: policy.id, outcome: 'model-invalid', certificate: false, status: 'model-invalid', error: String(error?.message ?? error), margins: { capture: null, friction: null, reach: null }, modelVersion: null, plan: null });
      }
    }
  }
  return rows;
}

export async function runEvaluation({ core, manifest = createCampaignManifest() }) {
  let executed;
  try {
    executed = await executeCampaign({ manifest, core });
  } catch (error) {
    return blockedReport(manifest, error);
  }
  const selectedCase = selectMatchedCase(manifest);
  const errors = [];
  let interventions = { selectedCaseId: selectedCase?.id ?? null, kinds: ['gear', 'latency'], gear: null, latency: null, status: 'complete' };
  let sensitivity = { declaration: 'predeclared', selectedCaseId: selectedCase?.id ?? null, checks: [], status: 'complete' };
  try {
    interventions = { ...(await runInterventions({ manifest, core, selectedCase })), status: 'complete' };
  } catch (error) {
    errors.push(`interventions: ${String(error?.message ?? error)}`);
    interventions.status = 'not-run';
  }
  try {
    sensitivity = { ...(await runSensitivity({ manifest, core, selectedCase })), status: 'complete' };
  } catch (error) {
    errors.push(`sensitivity: ${String(error?.message ?? error)}`);
    sensitivity.status = 'not-run';
  }
  const edgeResults = await runEdgeCases(manifest, core);
  const commands = {
    solve: executed.rows.some((row) => !row.diagnostics?.solveError),
    searchEnvelope: executed.rows.some((row) => row.diagnostics?.searchEnvelope !== undefined),
    findRepair: interventions.status === 'complete',
  };
  const rowErrors = executed.rows.filter((row) => row.diagnostics?.solveError || row.diagnostics?.searchEnvelopeError).length;
  if (rowErrors) errors.push(`${rowErrors} core solve/search operations failed; affected rows were retained.`);
  const report = buildCampaignReport({
    manifest,
    rows: executed.rows,
    edgeResults,
    execution: { status: errors.length ? 'partial' : 'complete', commands, ...(errors.length ? { errors } : {}) },
    interventions,
    sensitivity,
  });
  return report;
}

export async function runDefaultEvaluation({ manifest = createCampaignManifest() } = {}) {
  try {
    const core = await loadCore();
    return await runEvaluation({ core, manifest });
  } catch (error) {
    return blockedReport(manifest, error);
  }
}

export async function writeEvaluation(report, { jsonPath = REPORT_PATH, csvPath = CSV_PATH } = {}) {
  await mkdir(dirname(jsonPath), { recursive: true });
  await mkdir(dirname(csvPath), { recursive: true });
  await writeFile(jsonPath, canonicalJson(report), 'utf8');
  await writeFile(csvPath, toCampaignCsv(report.rows ?? []), 'utf8');
  return { jsonPath, csvPath };
}

async function loadCore() {
  return import('../src/core/model.mjs');
}

async function main() {
  const manifest = createCampaignManifest();
  let report;
  try {
    const core = await loadCore();
    report = await runEvaluation({ core, manifest });
  } catch (error) {
    report = blockedReport(manifest, error);
  }
  const paths = await writeEvaluation(report);
  const state = report.execution.status;
  console.log(`FALLLINE campaign: ${state}; manifest=${report.counts.manifestCases}; retainedRows=${report.counts.retainedRows}`);
  console.log(`Report: ${paths.jsonPath}`);
  console.log(`CSV: ${paths.csvPath}`);
  if (state !== 'complete') {
    console.error(`Campaign core unavailable or failed: ${report.execution.error ?? 'unknown error'}`);
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) await main();
