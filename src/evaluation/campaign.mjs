const POLICY_ORDER = ['ankle', 'fixed', 'search'];

export const DEFAULT_BASE_CONFIG = Object.freeze({
  mass: 32,
  height: 0.72,
  legLength: 0.94,
  footHalf: 0.09,
  ankleTorque: 22,
  friction: 0.65,
  maxStep: 0.65,
  latency: 0.07,
  gearRatio: 12,
  efficiency: 0.85,
  motorStall: 2,
  motorNoLoad: 220,
  rotorInertia: 0.00012,
  swingInertia: 0.35,
  swingRadius: 0.65,
  swingGravity: 7.3575,
  swingDamping: 0.10,
  terminalMargin: 0.005,
  impulse: 23.2,
  policy: 'search',
  dt: 0.005,
  horizon: 3.5,
});

const DEFAULT_IMPULSES = [-35, -23.2, -12, 0, 12, 23.2, 35];
const DEFAULT_GEARS = [8, 12, 16, 20, 24];
const DEFAULT_LATENCIES = [0.03, 0.05, 0.07, 0.09, 0.11, 0.13];
const DEFAULT_POLICIES = [
  { id: 'ankle', label: 'Ankle-only baseline', policy: 'ankle', latency: 0.07 },
  { id: 'fixed', label: 'Fixed 400 ms baseline', policy: 'fixed', latency: 0.07, duration: 0.4 },
  { id: 'search', label: 'Optimized bounded search', policy: 'search', latency: 0.07 },
];

function numberList(values, name) {
  if (!Array.isArray(values) || values.length === 0) throw new TypeError(`${name} must be a non-empty array`);
  const result = values.map((value) => {
    if (typeof value !== 'number' || !Number.isFinite(value)) throw new TypeError(`${name} must contain finite numbers`);
    return value;
  });
  return [...new Set(result)];
}

function stableNumber(value) {
  return Number(value.toFixed(12));
}

function caseLabel(impulse) {
  if (impulse === 0) return 'quiet';
  return impulse < 0 ? 'negative' : 'positive';
}

function caseId(impulse, gearRatio, latency) {
  const sign = impulse < 0 ? 'n' : impulse > 0 ? 'p' : 'q';
  const i = String(Math.abs(impulse)).replace('.', 'd');
  const g = String(gearRatio).replace('.', 'd');
  const l = String(Math.round(latency * 1000)).padStart(3, '0');
  return `${sign}${i}-g${g}-l${l}`;
}

/** Build the fixed, finite campaign manifest without random sampling. */
export function createCampaignManifest(options = {}) {
  const impulses = numberList(options.impulses ?? DEFAULT_IMPULSES, 'impulses');
  const gearRatios = numberList(options.gearRatios ?? DEFAULT_GEARS, 'gearRatios');
  const latencies = numberList(options.latencies ?? DEFAULT_LATENCIES, 'latencies');
  const baseConfig = { ...DEFAULT_BASE_CONFIG, ...(options.baseConfig ?? {}) };
  const cases = [];
  for (const impulse of impulses) {
    for (const gearRatio of gearRatios) {
      for (const latency of latencies) {
        const id = caseId(impulse, gearRatio, latency);
        cases.push({
          id,
          label: caseLabel(impulse),
          scenario: 'matched-valid',
          config: { ...baseConfig, impulse, gearRatio, latency },
        });
      }
    }
  }
  return {
    schemaVersion: 'fallline-campaign-1',
    seed: 'fixed-manifest-v1',
    definition: {
      title: 'FALLLINE bounded synthetic campaign',
      scope: 'Synthetic scenario assumptions only; not held-out hardware data.',
      purpose: 'Compare declared one-step controller policies under matched mass, impulse, sign, and constraints.',
      baselines: 'ankle-only and fixed 400 ms; optimized bounded search is the intervention design.',
      policies: DEFAULT_POLICIES.map((policy) => ({ ...policy })),
      dimensions: { impulses, gearRatios, latencies },
      counts: { cases: cases.length, policies: DEFAULT_POLICIES.length, expectedRows: cases.length * DEFAULT_POLICIES.length },
      constraints: { fixedDurationSeconds: 0.4, searchTimeMin: 0.12, searchTimeMax: 0.65, searchPositionMin: 0.005, searchPositionMax: baseConfig.maxStep },
      metrics: {
        capacity: { field: 'plan.capacity', units: 'N·s', aggregationInterpretation: 'reported-plan-values-not-maxima', definition: 'Reported core plan value: a certified step stores the verified requested impulse as a lower bound, not a maximum; ankle bounds and uncertified search estimates have different semantics. No value is an observed hardware threshold.' },
        certificateRate: { numerator: 'certificates', denominator: 'retained rows within the same policy' },
        pairedCapacityGain: { baseline: 'ankle', field: 'plan.capacity', calculation: 'candidate minus ankle for case IDs with finite capacity in both rows', denominator: 'finite matched case pairs', interpretation: 'reported-value-delta-not-maximum-capacity-gain', limitation: 'Legacy capacityGain and meanAbsoluteGain names retain signed reported-value differences for compatibility. Mixed plan semantics prohibit interpreting them as gains in maximum recoverable impulse.' },
      },
      exclusion: 'Impossible and invalid-contact probes are reported separately and are not pooled with the matched campaign.',
    },
    cases,
    edgeCases: [
      {
        id: 'edge-impossible-high-impulse',
        label: 'impossible',
        scenario: 'separate-impossible',
        config: { ...baseConfig, impulse: 250, gearRatio: 12, latency: 0.07, maxStep: 0.65 },
      },
      {
        id: 'edge-invalid-contact',
        label: 'invalid-contact',
        scenario: 'separate-invalid-contact',
        config: { ...baseConfig, impulse: 12, gearRatio: 12, latency: 0.07, maxStep: 0 },
      },
    ],
  };
}

function assertFiniteOrNull(value, path) {
  if (value !== null && (typeof value !== 'number' || !Number.isFinite(value))) {
    throw new TypeError(`${path} must be a finite number or null`);
  }
}

function validateRow(row) {
  if (!row || typeof row !== 'object') throw new TypeError('campaign row must be an object');
  for (const field of ['caseId', 'policy', 'outcome', 'modelVersion']) {
    if (typeof row[field] !== 'string' || row[field].length === 0) throw new TypeError(`row.${field} must be a string`);
  }
  for (const field of ['certificate', 'settled']) {
    if (typeof row[field] !== 'boolean') throw new TypeError(`row.${field} must be boolean`);
  }
  const numericPaths = [
    ['terminalTime', row.terminalTime],
    ['plan.duration', row.plan?.duration], ['plan.position', row.plan?.position],
    ['plan.capacity', row.plan?.capacity], ['plan.utilization', row.plan?.utilization],
    ['ideal.instantBound', row.ideal?.instantBound], ['ideal.ankleBound', row.ideal?.ankleBound],
    ['summary.captureMargin', row.summary?.captureMargin], ['summary.peakMotorUtilization', row.summary?.peakMotorUtilization],
    ['summary.minFrictionMargin', row.summary?.minFrictionMargin], ['summary.minReachMargin', row.summary?.minReachMargin],
  ];
  for (const [path, value] of numericPaths) assertFiniteOrNull(value, `row.${path}`);
  if (!row.config || typeof row.config !== 'object') throw new TypeError('row.config must be an object');
  for (const [key, value] of Object.entries(row.config)) {
    if (typeof value === 'number' && !Number.isFinite(value)) throw new TypeError(`row.config.${key} must be finite`);
  }
}

function sortedObject(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (Array.isArray(value)) return value.map(sortedObject);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, sortedObject(value[key])]));
  }
  return value;
}

export function canonicalJson(value) {
  return `${JSON.stringify(sortedObject(value), null, 2)}\n`;
}

function mean(values) {
  return values.length === 0 ? null : values.reduce((sum, value) => sum + value, 0) / values.length;
}

function policyStats(rows, policy) {
  const selected = rows.filter((row) => row.policy === policy);
  const certificates = selected.filter((row) => row.certificate).length;
  const finiteCapacities = selected.map((row) => row.plan.capacity).filter((value) => value !== null);
  const margins = selected.map((row) => row.summary.captureMargin).filter((value) => value !== null);
  return {
    policy,
    rows: selected.length,
    certificates,
    failures: selected.length - certificates,
    certificateRate: selected.length ? certificates / selected.length : null,
    finiteCapacityRows: finiteCapacities.length,
    meanCapacity: mean(finiteCapacities),
    minCaptureMargin: margins.length ? Math.min(...margins) : null,
    maxCaptureMargin: margins.length ? Math.max(...margins) : null,
  };
}

function pairedCapacity(rows, baseline, policy) {
  const left = new Map(rows.filter((row) => row.policy === baseline).map((row) => [row.caseId, row.plan.capacity]));
  const right = new Map(rows.filter((row) => row.policy === policy).map((row) => [row.caseId, row.plan.capacity]));
  const pairs = [];
  for (const [caseId, baselineCapacity] of left) {
    const candidateCapacity = right.get(caseId);
    if (Number.isFinite(baselineCapacity) && Number.isFinite(candidateCapacity)) {
      pairs.push({ caseId, baselineCapacity, candidateCapacity, absoluteGain: candidateCapacity - baselineCapacity });
    }
  }
  return {
    baseline,
    policy,
    pairedDenominator: pairs.length,
    meanAbsoluteGain: mean(pairs.map((pair) => pair.absoluteGain)),
    pairs,
  };
}

/** Reduce retained rows without pooling unlike policy denominators. */
export function reduceCampaign(rows) {
  if (!Array.isArray(rows)) throw new TypeError('campaign rows must be an array');
  const seen = new Set();
  for (const row of rows) {
    validateRow(row);
    const key = `${row.caseId}\u0000${row.policy}`;
    if (seen.has(key)) throw new Error(`duplicate campaign row: ${row.caseId}/${row.policy}`);
    seen.add(key);
  }
  const byPolicy = POLICY_ORDER.map((policy) => policyStats(rows, policy));
  const capacityGain = [];
  for (const policy of POLICY_ORDER) {
    if (policy === 'ankle') continue;
    capacityGain.push(pairedCapacity(rows, 'ankle', policy));
  }
  return {
    rowCount: rows.length,
    caseCount: new Set(rows.map((row) => row.caseId)).size,
    policyOrder: [...POLICY_ORDER],
    byPolicy,
    capacityGain,
  };
}

function csvCell(value) {
  if (value === null || value === undefined) return '';
  const text = typeof value === 'object' ? JSON.stringify(value) : String(value);
  return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

const CSV_COLUMNS = [
  'caseId', 'scenario', 'label', 'impulse', 'mass', 'gearRatio', 'latency', 'policy', 'outcome', 'certificate', 'settled',
  'modelVersion', 'terminalTime', 'planKind', 'duration', 'position', 'capacity', 'utilization', 'instantBound', 'ankleBound',
  'captureMargin', 'peakMotorUtilization', 'minFrictionMargin', 'minReachMargin',
];

function rowForCsv(row) {
  const values = {
    caseId: row.caseId, scenario: row.scenario ?? '', label: row.label ?? '', impulse: row.config.impulse,
    mass: row.config.mass, gearRatio: row.config.gearRatio, latency: row.config.latency, policy: row.policy,
    outcome: row.outcome, certificate: row.certificate, settled: row.settled, modelVersion: row.modelVersion,
    terminalTime: row.terminalTime, planKind: row.plan?.kind ?? '', duration: row.plan?.duration ?? null,
    position: row.plan?.position ?? null, capacity: row.plan?.capacity ?? null, utilization: row.plan?.utilization ?? null,
    instantBound: row.ideal?.instantBound ?? null, ankleBound: row.ideal?.ankleBound ?? null,
    captureMargin: row.summary?.captureMargin ?? null, peakMotorUtilization: row.summary?.peakMotorUtilization ?? null,
    minFrictionMargin: row.summary?.minFrictionMargin ?? null, minReachMargin: row.summary?.minReachMargin ?? null,
  };
  return CSV_COLUMNS.map((column) => csvCell(values[column]));
}

export function toCampaignCsv(rows) {
  for (const row of rows) validateRow(row);
  return [CSV_COLUMNS.join(','), ...rows.map(rowForCsv).map((cells) => cells.join(','))].join('\n') + '\n';
}

export const campaignPolicies = POLICY_ORDER;
export const campaignDefaults = Object.freeze({
  impulses: [...DEFAULT_IMPULSES],
  gearRatios: [...DEFAULT_GEARS],
  latencies: [...DEFAULT_LATENCIES],
});

export function stableCaseConfig(manifestCase, policyDefinition) {
  const config = { ...manifestCase.config, policy: policyDefinition.policy };
  return config;
}

export function roundForReport(value) {
  return typeof value === 'number' && Number.isFinite(value) ? stableNumber(value) : value;
}
