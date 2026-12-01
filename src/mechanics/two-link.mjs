const EPS = 1e-12;

const DEFAULT_PARAMS = Object.freeze({
  l1: 0.47,
  l2: 0.47,
  m1: 1.8,
  m2: 1.2,
  com1: 0.235,
  com2: 0.235,
  I1: 1.8 * 0.47 ** 2 / 12,
  I2: 1.2 * 0.47 ** 2 / 12,
  gravity: 9.81,
  hipHeight: 0.72,
  kneeBranch: 'positive',
  q1Min: -Math.PI,
  q1Max: Math.PI,
  q2Min: -Math.PI + 1e-6,
  q2Max: Math.PI - 1e-6,
  singularityThreshold: 1e-3,
  gearRatio: 12,
  gearEfficiency: 0.85,
  motorStallTorque: 2,
  motorNoLoadSpeed: 220,
  rotorInertia: 0.00012,
  includeMotorInertia: true,
  maxSamples: 101
});

function finite(value, name) {
  if (!Number.isFinite(value)) throw new TypeError(`${name} must be finite`);
  return value;
}

function positive(value, name) {
  finite(value, name);
  if (value <= 0) throw new RangeError(`${name} must be positive`);
  return value;
}

function normaliseParams(input = {}) {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) {
    throw new TypeError('params must be an object');
  }
  const p = { ...DEFAULT_PARAMS, ...input };
  for (const name of ['l1', 'l2', 'm1', 'm2', 'com1', 'com2', 'I1', 'I2']) {
    positive(p[name], name);
  }
  finite(p.gravity, 'gravity');
  if (p.gravity < 0) throw new RangeError('gravity must be non-negative');
  if (p.com1 > p.l1 || p.com2 > p.l2) throw new RangeError('link CoM offsets must lie on their links');
  for (const name of ['q1Min', 'q1Max', 'q2Min', 'q2Max', 'singularityThreshold']) finite(p[name], name);
  if (p.q1Min >= p.q1Max || p.q2Min >= p.q2Max) throw new RangeError('joint limits must be ordered');
  if (p.singularityThreshold < 0 || p.singularityThreshold >= 1) {
    throw new RangeError('singularityThreshold must be in [0, 1)');
  }
  if (p.kneeBranch !== 'positive' && p.kneeBranch !== 'negative') {
    throw new RangeError("kneeBranch must be 'positive' or 'negative'");
  }
  positive(p.gearRatio, 'gearRatio');
  positive(p.gearEfficiency, 'gearEfficiency');
  if (p.gearEfficiency > 1) throw new RangeError('gearEfficiency cannot exceed 1');
  positive(p.motorStallTorque, 'motorStallTorque');
  positive(p.motorNoLoadSpeed, 'motorNoLoadSpeed');
  if (p.rotorInertia < 0 || !Number.isFinite(p.rotorInertia)) throw new RangeError('rotorInertia must be non-negative and finite');
  if (typeof p.includeMotorInertia !== 'boolean') throw new TypeError('includeMotorInertia must be boolean');
  if (!Number.isInteger(p.maxSamples) || p.maxSamples < 2) throw new RangeError('maxSamples must be an integer >= 2');
  return p;
}

function vector2(value, name) {
  if (Array.isArray(value)) {
    if (value.length !== 2) throw new TypeError(`${name} must have two entries`);
    return [finite(value[0], `${name}[0]`), finite(value[1], `${name}[1]`)];
  }
  if (value && typeof value === 'object') {
    const a = value.q1 ?? value.x ?? value[0];
    const b = value.q2 ?? value.z ?? value[1];
    return [finite(a, `${name}[0]`), finite(b, `${name}[1]`)];
  }
  throw new TypeError(`${name} must be a two-entry array or object`);
}

function jointVector(value, name) {
  return vector2(value, name);
}

function linkUnit(angle) {
  return { x: Math.cos(angle), z: Math.sin(angle) };
}

function forwardKinematics(q, params = {}) {
  const p = normaliseParams(params);
  const [q1, q2] = jointVector(q, 'q');
  const q12 = q1 + q2;
  return {
    x: p.l1 * Math.cos(q1) + p.l2 * Math.cos(q12),
    z: p.l1 * Math.sin(q1) + p.l2 * Math.sin(q12)
  };
}

function inverseKinematics(x, z, params = {}) {
  const p = normaliseParams(params);
  finite(x, 'x');
  finite(z, 'z');
  const r2 = x * x + z * z;
  const maxReach = p.l1 + p.l2;
  const minReach = Math.abs(p.l1 - p.l2);
  const reachTolerance = 1e-10 * Math.max(1, maxReach * maxReach);
  if (r2 > maxReach * maxReach + reachTolerance || r2 < minReach * minReach - reachTolerance) {
    throw new RangeError('target is unreachable for the declared two-link geometry');
  }
  const cosine = (r2 - p.l1 * p.l1 - p.l2 * p.l2) / (2 * p.l1 * p.l2);
  if (cosine < -1 - 1e-10 || cosine > 1 + 1e-10) {
    throw new RangeError('target is unreachable for the declared two-link geometry');
  }
  const c2 = Math.max(-1, Math.min(1, cosine));
  const s2 = (p.kneeBranch === 'positive' ? 1 : -1) * Math.sqrt(Math.max(0, 1 - c2 * c2));
  const q2 = Math.atan2(s2, c2);
  const rawQ1 = Math.atan2(z, x) - Math.atan2(p.l2 * s2, p.l1 + p.l2 * c2);
  const q1 = Math.atan2(Math.sin(rawQ1), Math.cos(rawQ1));
  return [q1, q2];
}

function linkJacobians(q, p) {
  const [q1, q2] = q;
  const q12 = q1 + q2;
  const j1 = [[-p.com1 * Math.sin(q1)], [p.com1 * Math.cos(q1)]];
  const j2 = [
    [-p.l1 * Math.sin(q1) - p.com2 * Math.sin(q12), -p.com2 * Math.sin(q12)],
    [p.l1 * Math.cos(q1) + p.com2 * Math.cos(q12), p.com2 * Math.cos(q12)]
  ];
  return { j1, j2 };
}

function massMatrix(q, p) {
  const [, q2] = q;
  const c2 = Math.cos(q2);
  const motor = p.includeMotorInertia ? p.gearRatio ** 2 * p.rotorInertia : 0;
  const m11 = p.I1 + p.I2 + p.m1 * p.com1 ** 2 + p.m2 * (p.l1 ** 2 + p.com2 ** 2 + 2 * p.l1 * p.com2 * c2) + motor;
  const m12 = p.I2 + p.m2 * (p.com2 ** 2 + p.l1 * p.com2 * c2);
  const m22 = p.I2 + p.m2 * p.com2 ** 2 + motor;
  return [[m11, m12], [m12, m22]];
}

function coriolis(q, qd, p) {
  const [, q2] = q;
  const [dq1, dq2] = qd;
  const h = -p.m2 * p.l1 * p.com2 * Math.sin(q2);
  return [h * (2 * dq1 * dq2 + dq2 * dq2), -h * dq1 * dq1];
}

function gravityVector(q, p) {
  const [q1, q2] = q;
  const q12 = q1 + q2;
  return [
    p.gravity * ((p.m1 * p.com1 + p.m2 * p.l1) * Math.cos(q1) + p.m2 * p.com2 * Math.cos(q12)),
    p.gravity * p.m2 * p.com2 * Math.cos(q12)
  ];
}

function baseLoad(q, p, baseAcceleration) {
  const [ax, az] = vector2(baseAcceleration, 'baseAcceleration');
  const { j1, j2 } = linkJacobians(q, p);
  return [
    p.m1 * (j1[0][0] * ax + j1[1][0] * az) + p.m2 * (j2[0][0] * ax + j2[1][0] * az),
    p.m2 * (j2[0][1] * ax + j2[1][1] * az)
  ];
}

function inverseDynamics(q, qd, qdd, params = {}, baseAcceleration = { x: 0, z: 0 }) {
  const p = normaliseParams(params);
  const position = jointVector(q, 'q');
  const velocity = jointVector(qd, 'qd');
  const acceleration = jointVector(qdd, 'qdd');
  const M = massMatrix(position, p);
  const C = coriolis(position, velocity, p);
  const G = gravityVector(position, p);
  const B = baseLoad(position, p, baseAcceleration);
  const tau = [
    M[0][0] * acceleration[0] + M[0][1] * acceleration[1] + C[0] + G[0] + B[0],
    M[1][0] * acceleration[0] + M[1][1] * acceleration[1] + C[1] + G[1] + B[1]
  ];
  return { tau, massMatrix: M, coriolis: C, gravity: G, base: B };
}

function firstFinite(...values) {
  return values.find((value) => Number.isFinite(value));
}

function pointFromSample(sample, pointName, fallbackZ) {
  const point = sample[pointName];
  if (point && typeof point === 'object') {
    return { x: firstFinite(point.x, point[0]), z: firstFinite(point.z, point.y, point[1], fallbackZ) };
  }
  return null;
}

function sampleField(sample, names) {
  for (const name of names) {
    const value = sample[name];
    if (Number.isFinite(value)) return value;
  }
  return null;
}

function extractTraceSample(sample, run, params) {
  const comPoint = pointFromSample(sample, 'com', params.hipHeight);
  const footPoint = pointFromSample(sample, 'foot');
  const hipX = firstFinite(comPoint?.x, sampleField(sample, ['comX', 'hipX', 'x'])) ?? null;
  const hipZ = firstFinite(comPoint?.z, sampleField(sample, ['comZ', 'hipZ', 'z']), params.hipHeight, run.config?.height) ?? null;
  const footX = firstFinite(
    footPoint?.x,
    sampleField(sample, ['footX', 'swingFoot', 'swingX', 'stepPosition'])
  ) ?? null;
  const footZ = firstFinite(
    footPoint?.z,
    sampleField(sample, ['footZ', 'swingFootZ', 'swingHeight'])
  ) ?? null;
  const t = sampleField(sample, ['t', 'time']);
  return {
    t,
    base: { x: hipX, z: hipZ },
    foot: { x: footX, z: footZ },
    phase: typeof sample.phase === 'string' ? sample.phase : null,
    source: sample
  };
}

function isTouchdown(sample, index, trace, events) {
  const phase = (sample.phase || '').toLowerCase();
  if (phase.includes('touchdown')) return true;
  const previous = index > 0 ? (trace[index - 1].phase || '').toLowerCase() : '';
  if ((phase.includes('capture') || phase.includes('stance')) && previous.includes('swing')) return true;
  return events.some((event) => {
    if (!event || typeof event !== 'object' || !Number.isFinite(event.t)) return false;
    return Math.abs(event.t - sample.t) <= 1e-9 && String(event.type || event.id || '').toLowerCase().includes('touchdown');
  });
}

function eventIsTouchdown(event) {
  return Boolean(event && typeof event === 'object'
    && String(event.type || event.id || '').toLowerCase().includes('touchdown')
    && Number.isFinite(event.t));
}

function samePhysicalFootAcrossTouchdown(previousSource, currentSource, currentFoot) {
  if (!previousSource || !currentSource) return false;
  const previousSwingFoot = sampleField(previousSource, ['swingFoot', 'swingX', 'stepPosition']);
  const currentSwingFoot = sampleField(currentSource, ['swingFoot', 'swingX', 'stepPosition']);
  const currentStanceFoot = sampleField(currentSource, ['stanceFoot']);
  if (![previousSwingFoot, currentSwingFoot, currentStanceFoot, currentFoot?.x, currentFoot?.z].every(Number.isFinite)) return false;
  // Core repeats the exchanged grounded foot in stanceFoot and swingFoot.
  // This convention-based continuity inference is not proof of limb identity:
  // the observed foot coordinates must also match the ground-zero contact.
  return Math.abs(currentSwingFoot - currentStanceFoot) <= 1e-9
    && Math.abs(currentFoot.x - currentStanceFoot) <= 1e-9
    && Math.abs(currentFoot.z) <= 1e-9;
}

function buildSegments(trace, events) {
  let segment = 0;
  return trace.map((sample, index) => {
    if (index > 0) {
      const phaseBoundary = isTouchdown(sample, index, trace, []);
      const eventBoundary = events.some((event) => eventIsTouchdown(event)
        && trace[index - 1].t < event.t && event.t <= sample.t);
      if (phaseBoundary || eventBoundary) segment += 1;
    }
    return segment;
  });
}

function polynomialDerivative(points, at, order) {
  if (points.length < order + 1) return null;
  let result = 0;
  for (let j = 0; j < points.length; j += 1) {
    let polynomial = [1];
    let denominator = 1;
    for (let k = 0; k < points.length; k += 1) {
      if (k === j) continue;
      const next = Array(polynomial.length + 1).fill(0);
      for (let c = 0; c < polynomial.length; c += 1) {
        next[c] -= polynomial[c] * (points[k].x - at);
        next[c + 1] += polynomial[c];
      }
      polynomial = next;
      denominator *= points[j].x - points[k].x;
    }
    const coefficient = polynomial[order] * factorial(order) / denominator;
    result += coefficient * points[j].y;
  }
  return result;
}

function factorial(value) {
  let result = 1;
  for (let i = 2; i <= value; i += 1) result *= i;
  return result;
}

function derivativeAt(values, times, segments, index, order) {
  if (values[index] === null || !Number.isFinite(values[index])) return null;
  const side = (step) => {
    const found = [];
    for (let candidate = index + step; candidate >= 0 && candidate < values.length && found.length < 2; candidate += step) {
      if (segments[candidate] !== segments[index] || !Number.isFinite(values[candidate])) break;
      found.push(candidate);
    }
    return found;
  };
  const left = side(-1);
  const right = side(1);
  let selected;
  if (left.length && right.length) selected = [left[0], index, right[0]];
  else if (left.length >= 2) selected = [left[1], left[0], index];
  else if (right.length >= 2) selected = [index, right[0], right[1]];
  else if (order === 1 && (left.length || right.length)) selected = left.length ? [left[0], index] : [index, right[0]];
  else return null;
  if (selected.length < order + 1) return null;
  return polynomialDerivative(selected.map((i) => ({ x: times[i], y: values[i] })), times[index], order);
}

function selectTraceIndices(trace, events, maxSamples) {
  if (trace.length <= maxSamples) return trace.map((_, index) => index);
  const required = new Set([0, trace.length - 1]);
  for (let i = 1; i < trace.length; i += 1) {
    if (isTouchdown(trace[i], i, trace, events)) required.add(i);
  }
  for (const event of events) {
    if (!event || !Number.isFinite(event.t)) continue;
    let nearest = 0;
    let distance = Infinity;
    trace.forEach((sample, index) => {
      const candidateDistance = Math.abs(sample.t - event.t);
      if (candidateDistance < distance) {
        distance = candidateDistance;
        nearest = index;
      }
    });
    required.add(nearest);
  }
  const indices = [...required].sort((a, b) => a - b);
  if (indices.length >= maxSamples) return indices.slice(0, maxSamples).sort((a, b) => a - b);
  const selected = new Set(indices);
  for (let i = 0; i < maxSamples && selected.size < maxSamples; i += 1) {
    const candidate = Math.round(i * (trace.length - 1) / (maxSamples - 1));
    selected.add(candidate);
  }
  return [...selected].sort((a, b) => a - b);
}

function optionNumber(options, name, fallback) {
  return Number.isFinite(options[name]) ? options[name] : fallback;
}

function actuatorAvailability(speed, p, joint = 0) {
  const ratios = Array.isArray(p.gearRatio) ? p.gearRatio : [p.gearRatio, p.gearRatio];
  const efficiencies = Array.isArray(p.gearEfficiency) ? p.gearEfficiency : [p.gearEfficiency, p.gearEfficiency];
  const stall = Array.isArray(p.motorStallTorque) ? p.motorStallTorque : [p.motorStallTorque, p.motorStallTorque];
  const noLoad = Array.isArray(p.motorNoLoadSpeed) ? p.motorNoLoadSpeed : [p.motorNoLoadSpeed, p.motorNoLoadSpeed];
  const ratio = ratios[joint];
  const available = efficiencies[joint] * ratio * stall[joint] * Math.max(0, 1 - ratio * Math.abs(speed) / noLoad[joint]);
  return Number.isFinite(available) ? available : null;
}

function coreUtilization(sample) {
  const candidates = [sample.motorUtilization, sample.utilization];
  return firstFinite(...candidates);
}

function stanceScreen(sample, options, p) {
  const stance = options.stanceParams;
  if (!stance || !Number.isFinite(sample.fx) || !Number.isFinite(sample.fz)) return null;
  const hip = stance.hip || { x: sample.x, z: p.hipHeight };
  const ankle = stance.ankle || { x: sample.stanceFoot, z: 0 };
  if (![hip.x, hip.z, ankle.x, ankle.z].every(Number.isFinite)) return null;
  let knee;
  try {
    const relative = inverseKinematics(ankle.x - hip.x, ankle.z - hip.z, {
      ...p,
      kneeBranch: stance.kneeBranch || p.kneeBranch,
      q1Min: -Math.PI,
      q1Max: Math.PI,
      q2Min: -Math.PI,
      q2Max: Math.PI
    });
    const k = { x: hip.x + p.l1 * Math.cos(relative[0]), z: hip.z + p.l1 * Math.sin(relative[0]) };
    knee = k;
  } catch {
    return { evaluated: false, reason: 'stance-geometry-unreachable' };
  }
  const contactX = firstFinite(sample.cop, sample.contactX, sample.u);
  if (!Number.isFinite(contactX)) return { evaluated: false, reason: 'contact-point-unavailable' };
  const ankleTorque = Math.abs((contactX - ankle.x) * sample.fz);
  const kneeTorque = Math.abs((contactX - knee.x) * sample.fz + knee.z * sample.fx);
  const ankleLimit = Number.isFinite(stance.ankleTorque) ? stance.ankleTorque : null;
  const kneeLimit = Number.isFinite(stance.kneeTorque) ? stance.kneeTorque : null;
  return {
    evaluated: true,
    ankleTorque,
    kneeTorque,
    ankleMargin: ankleLimit === null ? null : ankleLimit - ankleTorque,
    kneeMargin: kneeLimit === null ? null : kneeLimit - kneeTorque,
    disclaimer: 'massless-link contact-load proxy; no fictional stance load allocation'
  };
}

function auditRun(run, options = {}) {
  if (!run || typeof run !== 'object' || !Array.isArray(run.samples)) {
    throw new TypeError('auditRun requires a run with a samples array');
  }
  const events = Array.isArray(run.events) ? run.events : [];
  const inheritedParams = {
    ...(Number.isFinite(run.config?.height) ? { hipHeight: run.config.height } : {}),
    ...(Number.isFinite(run.config?.gearRatio) ? { gearRatio: run.config.gearRatio } : {}),
    ...(Number.isFinite(run.config?.efficiency) ? { gearEfficiency: run.config.efficiency } : {}),
    ...(Number.isFinite(run.config?.motorStall) ? { motorStallTorque: run.config.motorStall } : {}),
    ...(Number.isFinite(run.config?.motorNoLoad) ? { motorNoLoadSpeed: run.config.motorNoLoad } : {}),
    ...(Number.isFinite(run.config?.rotorInertia) ? { rotorInertia: run.config.rotorInertia } : {})
  };
  const p = normaliseParams({ ...inheritedParams, ...(run.articulatedParams || {}), ...(options.params || {}) });
  const raw = run.samples.map((sample) => extractTraceSample(sample, run, p));
  if (raw.length === 0) throw new RangeError('auditRun requires at least one run sample');
  if (raw.some((sample) => !Number.isFinite(sample.t))) throw new TypeError('run samples require finite times');
  for (let i = 1; i < raw.length; i += 1) {
    if (!(raw[i].t > raw[i - 1].t)) throw new RangeError('run sample times must be strictly increasing');
  }
  const maxSamples = Math.min(101, Math.max(2, Math.floor(optionNumber(options, 'maxSamples', p.maxSamples))));
  const trace = raw;
  const sourceSamples = run.samples;
  const segments = buildSegments(trace, events);
  const fields = {
    baseX: trace.map((s) => s.base.x),
    baseZ: trace.map((s) => s.base.z),
    footX: trace.map((s) => s.foot.x),
    footZ: trace.map((s) => s.foot.z)
  };
  const baseAx = fields.baseX.map((_, i) => derivativeAt(fields.baseX, trace.map((s) => s.t), segments, i, 2));
  const baseAz = fields.baseZ.map((_, i) => derivativeAt(fields.baseZ, trace.map((s) => s.t), segments, i, 2));
  const qValues = trace.map((sample) => {
    if (![sample.base.x, sample.base.z, sample.foot.x, sample.foot.z].every(Number.isFinite)) return null;
    try {
      const q = inverseKinematics(sample.foot.x - sample.base.x, sample.foot.z - sample.base.z, p);
      const c2 = Math.cos(q[1]);
      const singular = Math.abs(Math.sin(q[1])) < p.singularityThreshold;
      return { q, singular, limits: false, c2 };
    } catch (error) {
      return { q: null, singular: false, limits: false, reason: error.message };
    }
  });
  for (let i = 1; i < qValues.length; i += 1) {
    const sameSegment = segments[i] === segments[i - 1];
    const sameFootAcrossTouchdown = segments[i] !== segments[i - 1]
      && samePhysicalFootAcrossTouchdown(sourceSamples[i - 1], sourceSamples[i], trace[i].foot);
    if (!qValues[i]?.q || !qValues[i - 1]?.q || (!sameSegment && !sameFootAcrossTouchdown)) continue;
    for (let joint = 0; joint < 2; joint += 1) {
      qValues[i].q[joint] += 2 * Math.PI * Math.round((qValues[i - 1].q[joint] - qValues[i].q[joint]) / (2 * Math.PI));
    }
  }
  for (const value of qValues) {
    if (value?.q) {
      value.limits = value.q[0] < p.q1Min || value.q[0] > p.q1Max
        || value.q[1] < p.q2Min || value.q[1] > p.q2Max;
    }
  }
  const times = trace.map((sample) => sample.t);
  const qdValues = [0, 1].map((joint) => qValues.map((value) => value?.q ? value.q[joint] : null));
  const qd = qValues.map((value, i) => qdValues.map((values) => derivativeAt(values, times, segments, i, 1)));
  const qdd = qValues.map((value, i) => qdValues.map((values) => derivativeAt(values, times, segments, i, 2)));
  const footVx = fields.footX.map((_, i) => derivativeAt(fields.footX, trace.map((s) => s.t), segments, i, 1));
  const footVz = fields.footZ.map((_, i) => derivativeAt(fields.footZ, trace.map((s) => s.t), segments, i, 1));
  const allOutputSamples = trace.map((sample, i) => {
    const source = sourceSamples[i];
    const ik = qValues[i];
    const unavailable = [];
    if (![sample.base.x, sample.base.z, sample.foot.x, sample.foot.z].every(Number.isFinite)) unavailable.push('trajectory-unavailable');
    if (ik?.reason) unavailable.push('unreachable');
    if (ik?.singular) unavailable.push('singular-configuration');
    if (ik?.limits) unavailable.push('joint-limit');
    if (ik && !ik.singular && !ik.limits && !ik.reason && (!qd[i].every(Number.isFinite) || !qdd[i].every(Number.isFinite))) {
      unavailable.push('event-boundary-derivative-unavailable');
    }
    if (!Number.isFinite(baseAx[i]) || !Number.isFinite(baseAz[i])) unavailable.push('base-acceleration-unavailable');
    const dynamic = unavailable.length === 0 && ik?.q && qd[i].every(Number.isFinite) && qdd[i].every(Number.isFinite)
      ? inverseDynamics(ik.q, qd[i], qdd[i], p, { x: baseAx[i], z: baseAz[i] })
      : null;
    const available = dynamic ? [actuatorAvailability(qd[i][0], p, 0), actuatorAvailability(qd[i][1], p, 1)] : null;
    const utilization = dynamic && available?.every((value) => Number.isFinite(value))
      ? dynamic.tau.map((tau, joint) => available[joint] > EPS ? Math.abs(tau) / available[joint] : (Math.abs(tau) <= EPS ? 0 : null))
      : null;
    const unboundedUtilizationJoints = dynamic && available?.every((value) => Number.isFinite(value))
      ? dynamic.tau.flatMap((tau, joint) => available[joint] <= EPS && Math.abs(tau) > EPS ? [joint] : [])
      : [];
    const actuatorFeasible = Boolean(dynamic && available?.every(Number.isFinite)
      && dynamic.tau.every((tau, joint) => Math.abs(tau) <= available[joint] + EPS));
    const stance = options.evaluateStance ? stanceScreen({ ...source, x: sample.base.x, stanceFoot: source.stanceFoot }, options, p) : null;
    return {
      sourceSampleIndex: i,
      t: sample.t,
      phase: sample.phase,
      base: sample.base,
      foot: sample.foot,
      q: ik?.q || null,
      qd: dynamic ? qd[i] : null,
      qdd: dynamic ? qdd[i] : null,
      baseAcceleration: { x: baseAx[i], z: baseAz[i] },
      tau: dynamic?.tau || null,
      torqueAvailable: available,
      utilization,
      unboundedUtilizationJoints,
      torqueMargin: dynamic && available ? dynamic.tau.map((tau, joint) => available[joint] === null ? null : available[joint] - Math.abs(tau)) : null,
      actuatorFeasible,
      footVelocity: { x: footVx[i], z: footVz[i] },
      touchdown: isTouchdown(sample, i, trace, events),
      touchdownSpeed: isTouchdown(sample, i, trace, events) && Number.isFinite(footVx[i]) && Number.isFinite(footVz[i]) ? Math.hypot(footVx[i], footVz[i]) : null,
      valid: unavailable.length === 0,
      unavailable,
      stance,
      coreUtilization: coreUtilization(source)
    };
  });
  const selectedIndices = selectTraceIndices(trace, events, maxSamples);
  const outputSamples = selectedIndices.map((index) => allOutputSamples[index]);
  const availableSamples = allOutputSamples.filter((sample) => sample.valid && sample.tau);
  const utilizationValues = availableSamples.flatMap((sample) => sample.utilization || []).filter(Number.isFinite);
  const coreValues = allOutputSamples.map((sample) => sample.coreUtilization).filter(Number.isFinite);
  const touchdownSpeeds = allOutputSamples.map((sample) => sample.touchdownSpeed).filter(Number.isFinite);
  const stanceSamples = allOutputSamples.filter((sample) => sample.stance?.evaluated);
  const unboundedUtilizationCount = allOutputSamples.reduce((count, sample) => count + sample.unboundedUtilizationJoints.length, 0);
  const finiteMaxUtilization = utilizationValues.length ? Math.max(...utilizationValues) : null;
  const maxUtilizationStatus = unboundedUtilizationCount > 0 ? 'unbounded'
    : finiteMaxUtilization !== null ? 'finite' : 'unavailable';
  const maxUtilization = maxUtilizationStatus === 'finite' ? finiteMaxUtilization : null;
  const maxUtilizationReason = maxUtilizationStatus === 'unbounded'
    ? 'nonzero torque demand with zero available torque'
    : maxUtilizationStatus === 'unavailable' ? 'no finite joint utilization values were available' : null;
  const corePeak = coreValues.length ? Math.max(...coreValues) : null;
  const modelDisagreement = {
    available: maxUtilization !== null && corePeak !== null,
    articulatedPeakUtilization: maxUtilization,
    reducedOrderPeakUtilization: corePeak,
    peakUtilizationDelta: maxUtilization !== null && corePeak !== null ? maxUtilization - corePeak : null,
    classification: maxUtilization === null || corePeak === null ? 'comparison-unavailable'
      : corePeak <= 1 && maxUtilization > 1 ? 'reduced-order-passes-articulated-screen-exceeds-envelope'
        : corePeak > 1 && maxUtilization <= 1 ? 'reduced-order-exceeds-articulated-screen-passes'
          : 'same-side-of-declared-unit-utilization-threshold',
    comparability: 'utilization is comparable only when the reduced-order and articulated screens use matching synthetic motor-envelope parameters; trajectories and dynamics remain independent.',
    statement: 'Independent prescribed-trajectory articulated screen; does not validate coupled rigid-body contact or alter the reduced-order run.'
  };
  return {
    model: {
      name: 'planar-2R-articulated-load-screen',
      version: '1.0.3',
      fidelity: 'independent prescribed-trajectory inverse-dynamics screen',
      coordinates: 'world x-z plane; q1 from +x, q2 relative; SI units',
      trajectorySource: 'real run samples: CoM/base and sampled foot trace',
      modelDisagreement
    },
    assumptions: {
      geometry: 'synthetic two-link leg with declared link masses, CoM offsets and inertias',
      baseAnchor: 'run CoM position is used as the hip/base anchor because the reduced-order run has no separately sampled hip pose; this is a stated proxy, not inferred anatomy',
      trajectory: 'sampled world-frame foot path is prescribed; inverse dynamics does not feed back into the reduced-order run or guarantee tracking',
      gravity: `${p.gravity} m/s^2 in -z`,
      kneeBranch: p.kneeBranch,
      differentiation: 'event-aware nonuniform polynomial stencils; no smoothing and no stencil crosses touchdown',
      motor: 'synthetic symmetric speed-dependent output envelope with reflected rotor inertia',
      stance: options.evaluateStance ? 'optional massless-link contact-load proxy only when contact force and geometry are supplied' : 'not evaluated; no fictional stance load allocation',
      exclusions: ['no coupled full-body rigid-body contact rollout', 'no impact reset or compliance', 'no proof of joint tracking', 'no hardware, thermal, bearing or structural feasibility claim']
    },
    limits: {
      links: { l1: p.l1, l2: p.l2, m1: p.m1, m2: p.m2, com1: p.com1, com2: p.com2, I1: p.I1, I2: p.I2 },
      joints: { q1: [p.q1Min, p.q1Max], q2: [p.q2Min, p.q2Max], kneeBranch: p.kneeBranch, singularityThreshold: p.singularityThreshold },
      motor: { gearRatio: p.gearRatio, efficiency: p.gearEfficiency, stallTorque: p.motorStallTorque, noLoadSpeed: p.motorNoLoadSpeed, rotorInertia: p.rotorInertia },
      maxSamples
    },
    summary: {
      status: availableSamples.length > 0 ? 'screened' : 'no-available-samples',
      sampleCount: outputSamples.length,
      evaluatedSampleCount: allOutputSamples.length,
      availableCount: availableSamples.length,
      unavailableCount: allOutputSamples.length - availableSamples.length,
      singularCount: allOutputSamples.filter((sample) => sample.unavailable.includes('singular-configuration')).length,
      unreachableCount: allOutputSamples.filter((sample) => sample.unavailable.includes('unreachable')).length,
      actuatorFeasibleCount: availableSamples.filter((sample) => sample.actuatorFeasible).length,
      motorEnvelopeViolationCount: availableSamples.filter((sample) => !sample.actuatorFeasible).length,
      maxUtilization,
      maxUtilizationStatus,
      maxUtilizationReason,
      unboundedUtilizationCount,
      minTorqueMargin: availableSamples.flatMap((sample) => sample.torqueMargin || []).filter(Number.isFinite).length
        ? Math.min(...availableSamples.flatMap((sample) => sample.torqueMargin || []).filter(Number.isFinite)) : null,
      touchdownCount: outputSamples.filter((sample) => sample.touchdown).length,
      maxTouchdownSpeed: touchdownSpeeds.length ? Math.max(...touchdownSpeeds) : null,
      stanceEvaluatedCount: stanceSamples.length,
      modelDisagreement
    },
    samples: outputSamples
  };
}

export { DEFAULT_PARAMS, forwardKinematics, inverseKinematics, inverseDynamics, auditRun };
