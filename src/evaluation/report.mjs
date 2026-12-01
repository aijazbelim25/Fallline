import {
  campaignPolicies,
  canonicalJson,
  reduceCampaign,
  toCampaignCsv,
} from './campaign.mjs';

function finite(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function finiteOrNull(value) {
  return value === null || value === undefined ? null : finite(value) ? value : null;
}

function marginValue(summary, key) {
  return finiteOrNull(summary?.[key]);
}

/** Convert one core solve result into the retained campaign-row schema. */
export function makeCampaignRow(manifestCase, policyDefinition, run, metadata = {}) {
  if (!manifestCase || !policyDefinition || !run) throw new TypeError('manifest case, policy definition, and run are required');
  const status = run.status ?? 'model-invalid';
  const outcome = status === 'captured' && run.certificate ? 'captured' : status === 'model-invalid' ? 'model-invalid' : 'no-certificate';
  const config = { ...manifestCase.config, ...(run.config ?? {}), policy: policyDefinition.policy };
  return {
    caseId: manifestCase.id,
    scenario: manifestCase.scenario,
    label: manifestCase.label,
    policy: policyDefinition.id,
    config,
    outcome,
    certificate: run.certificate === true,
    settled: run.settled === true,
    terminalTime: finiteOrNull(run.terminalTime),
    plan: {
      kind: run.plan?.kind ?? 'none',
      duration: finiteOrNull(run.plan?.duration),
      position: finiteOrNull(run.plan?.position),
      touchdown: finiteOrNull(run.plan?.touchdown),
      utilization: finiteOrNull(run.plan?.utilization),
      capacity: finiteOrNull(run.plan?.capacity),
    },
    ideal: {
      instantBound: finiteOrNull(run.ideal?.instantBound),
      ankleBound: finiteOrNull(run.ideal?.ankleBound),
    },
    margins: {
      capture: marginValue(run.summary, 'captureMargin'),
      friction: marginValue(run.summary, 'minFrictionMargin'),
      reach: marginValue(run.summary, 'minReachMargin'),
    },
    summary: {
      captureMargin: marginValue(run.summary, 'captureMargin'),
      peakMotorUtilization: marginValue(run.summary, 'peakMotorUtilization'),
      minFrictionMargin: marginValue(run.summary, 'minFrictionMargin'),
      minReachMargin: marginValue(run.summary, 'minReachMargin'),
    },
    search: run.search ?? {},
    model: {
      version: run.modelVersion ?? null,
      status,
    },
    modelVersion: run.modelVersion ?? 'unknown',
    runId: run.id ?? null,
    diagnostics: metadata.diagnostics ?? null,
  };
}

function mean(values) {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
}

/** Capacity means are grouped by the declared gear, delay, and policy design. */
export function summarizeDesignCapacity(rows) {
  const groups = new Map();
  for (const row of rows) {
    const key = `${row.config.gearRatio}\u0000${row.config.latency}\u0000${row.policy}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  return [...groups.values()].map((group) => {
    const capacities = group.map((row) => row.plan.capacity).filter((value) => finite(value));
    return {
      gearRatio: group[0].config.gearRatio,
      latency: group[0].config.latency,
      policy: group[0].policy,
      rows: group.length,
      certificates: group.filter((row) => row.certificate).length,
      finiteCapacityRows: capacities.length,
      meanCapacity: mean(capacities),
    };
  }).sort((left, right) => left.gearRatio - right.gearRatio || left.latency - right.latency || campaignPolicies.indexOf(left.policy) - campaignPolicies.indexOf(right.policy));
}

function failureRecord(row) {
  return {
    caseId: row.caseId,
    policy: row.policy,
    outcome: row.outcome,
    certificate: row.certificate,
    margins: row.margins,
    model: row.model,
  };
}

/** Assemble deterministic public report data; timing diagnostics are intentionally omitted. */
export function buildCampaignReport({ manifest, rows, execution, interventions, sensitivity, edgeResults = [] }) {
  const reduced = reduceCampaign(rows);
  const failures = rows.filter((row) => !row.certificate).map(failureRecord);
  const modelVersions = [...new Set(rows.map((row) => row.modelVersion).filter(Boolean))].sort();
  return {
    schemaVersion: 'fallline-campaign-report-1',
    definition: manifest.definition,
    edgeCaseDefinitions: manifest.edgeCases,
    counts: {
      manifestCases: manifest.cases.length,
      expectedMatchedRows: manifest.cases.length * manifest.definition.policies.length,
      retainedRows: rows.length,
      retainedFailures: failures.length,
      retainedEdgeRows: edgeResults.length,
      modelVersions,
    },
    execution: execution ?? { status: 'unknown', commands: {} },
    byPolicy: reduced.byPolicy,
    capacityByDesign: summarizeDesignCapacity(rows),
    capacityGain: reduced.capacityGain,
    selectedCase: interventions?.selectedCaseId ?? null,
    interventions: interventions ?? { selectedCaseId: null, gear: null, latency: null },
    sensitivity: sensitivity ?? { declaration: 'predeclared', checks: [] },
    failures,
    rows,
    edgeResults,
  };
}

export { canonicalJson, toCampaignCsv };
