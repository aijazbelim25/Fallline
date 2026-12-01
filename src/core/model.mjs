export const MODEL_VERSION = 'fallline-rom-1.0.1';

export const DEFAULT_CONFIG = Object.freeze({
  mass: 32, height: 0.72, legLength: 0.94, footHalf: 0.09,
  ankleTorque: 22, friction: 0.65, maxStep: 0.65, latency: 0.070,
  gearRatio: 12, efficiency: 0.85, motorStall: 2, motorNoLoad: 220,
  rotorInertia: 0.00012, swingInertia: 0.35, swingRadius: 0.65,
  swingGravity: 7.3575, swingDamping: 0.10, terminalMargin: 0.005,
  impulse: 23.2, policy: 'search', dt: 0.005, horizon: 3.5,
});

const ENUMS = { policy: new Set(['search', 'fixed', 'ankle']) };
const LIMITS = {
  mass: [0.1, 1000], height: [0.1, 3], legLength: [0.2, 3], footHalf: [0.001, 0.5],
  ankleTorque: [0, 5000], friction: [0, 3], maxStep: [0.005, 2], latency: [0, 1],
  gearRatio: [1, 100], efficiency: [0.01, 1], motorStall: [0, 1000], motorNoLoad: [0.01, 10000],
  rotorInertia: [0, 10], swingInertia: [0, 100], swingRadius: [0.05, 3],
  swingGravity: [0, 1000], swingDamping: [0, 1000], terminalMargin: [0, 0.5],
  impulse: [-1000, 1000], dt: [0.0001, 0.1], horizon: [0.1, 30],
};

export function validateConfig(input = {}) {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) {
    throw new TypeError('config must be a flat object');
  }
  for (const key of Object.keys(input)) {
    if (!(key in DEFAULT_CONFIG)) throw new TypeError(`unknown config field: ${key}`);
  }
  const config = { ...DEFAULT_CONFIG, ...input };
  for (const [key, value] of Object.entries(config)) {
    if (key === 'policy') {
      if (!ENUMS.policy.has(value)) throw new RangeError(`invalid policy: ${value}`);
      continue;
    }
    if (typeof value !== 'number' || !Number.isFinite(value)) throw new TypeError(`${key} must be finite`);
    const [min, max] = LIMITS[key];
    if (value < min || value > max) throw new RangeError(`${key} must be in [${min}, ${max}]`);
  }
  if (config.terminalMargin >= config.footHalf) throw new RangeError('terminalMargin must be smaller than footHalf');
  if (Math.ceil(config.horizon / config.dt) > 100000) throw new RangeError('simulation workload exceeds limit');
  if (config.legLength <= config.height) throw new RangeError('legLength must exceed height');
  if (config.latency >= config.horizon) throw new RangeError('latency must be smaller than horizon');
  return config;
}

export function motorAvailable(config, jointSpeed) {
  const c = validateConfig(config);
  if (typeof jointSpeed !== 'number' || !Number.isFinite(jointSpeed)) throw new TypeError('jointSpeed must be finite');
  return c.efficiency * c.gearRatio * c.motorStall * Math.max(0, 1 - c.gearRatio * Math.abs(jointSpeed) / c.motorNoLoad);
}

export function swingAt(config, position, duration, elapsed) {
  const c = validateConfig(config);
  for (const [name, value] of Object.entries({ position, duration, elapsed })) {
    if (typeof value !== 'number' || !Number.isFinite(value)) throw new TypeError(`${name} must be finite`);
  }
  if (duration <= 0) throw new RangeError('duration must be positive');
  if (elapsed < 0 || elapsed > duration) throw new RangeError('elapsed must be within duration');
  const r = elapsed / duration;
  const s = 10 * r ** 3 - 15 * r ** 4 + 6 * r ** 5;
  const sd = 30 * r ** 2 - 60 * r ** 3 + 30 * r ** 4;
  const sdd = 60 * r - 180 * r ** 2 + 120 * r ** 3;
  const q = position / c.swingRadius * s;
  const qd = position / c.swingRadius * sd / duration;
  const qdd = position / c.swingRadius * sdd / (duration * duration);
  const demand = (c.swingInertia + c.gearRatio ** 2 * c.rotorInertia) * qdd
    + c.swingDamping * qd + c.swingGravity * Math.sin(q);
  const available = motorAvailable(c, qd);
  const utilization = available > 1e-12 ? Math.abs(demand) / available : (Math.abs(demand) < 1e-12 ? 0 : Number.MAX_VALUE);
  const result = { r, q, qd, qdd, demand, available, utilization, motorSpeed: qd };
  if (Object.values(result).some(value => !Number.isFinite(value))) throw new RangeError('swing result is not finite');
  return result;
}

const G = 9.81;
const ENVELOPE_CACHE = new Map();
const CACHE_LIMIT = 24;
const GUARD_IMPULSE_SAMPLES = 65;

function durationGrid(step) {
  const values = [];
  for (let i = 0, value = 0.12; value < 0.65 - 1e-12; i++, value = 0.12 + i * step) {
    values.push(Number(value.toFixed(12)));
  }
  values.push(0.65);
  return values;
}

function validateGrid(options, maxStep) {
  if (options === null || typeof options !== 'object' || Array.isArray(options)) throw new TypeError('options must be an object');
  const result = { timeStep: 0.005, positionStep: 0.005, actuatorSamples: 81, ...options };
  for (const [name, value] of Object.entries(result)) {
    if (!['timeStep', 'positionStep', 'actuatorSamples'].includes(name)) throw new TypeError(`unknown search option: ${name}`);
    if (!Number.isFinite(value)) throw new TypeError(`${name} must be finite`);
  }
  if (result.timeStep < 0.001 || result.timeStep > 0.1) throw new RangeError('timeStep must be in [0.001, 0.1]');
  if (result.positionStep < 0.001 || result.positionStep > 0.1) throw new RangeError('positionStep must be in [0.001, 0.1]');
  if (!Number.isInteger(result.actuatorSamples) || result.actuatorSamples < 81 || result.actuatorSamples > 2001) throw new RangeError('actuatorSamples must be an integer in [81, 2001]');
  const timeCount = durationGrid(result.timeStep).length;
  const positionCount = Math.ceil(maxStep / result.positionStep);
  if (timeCount * positionCount * result.actuatorSamples > 25000000) throw new RangeError('planning workload exceeds limit');
  return result;
}

function extrema(config, x, v, cop, duration) {
  const omega = Math.sqrt(G / config.height);
  const end = flow(x, v, cop, duration, omega);
  const points = [x, end.x];
  const ratio = -v / (omega * (x - cop));
  if (Math.abs(x - cop) > 1e-15 && Math.abs(ratio) < 1) {
    const t = Math.atanh(ratio) / omega;
    if (t > 0 && t < duration) points.push(flow(x, v, cop, t, omega).x);
  }
  return { end, points };
}

function candidateMargins(config, impulse, duration, position) {
  const omega = Math.sqrt(G / config.height);
  const b = Math.min(config.footHalf, config.ankleTorque / (config.mass * G));
  const reach = Math.sqrt(config.legLength ** 2 - config.height ** 2);
  const sign = Math.sign(impulse) || 1;
  const j = Math.abs(impulse);
  const d0 = extrema(config, 0, j / config.mass, 0, config.latency);
  const d1 = extrema(config, d0.end.x, d0.end.v, b, duration);
  const xiTouch = d1.end.x + d1.end.v / omega;
  const foot = position;
  const target = xiTouch;
  const frictionBefore = Math.min(...d0.points.map(x => config.friction - Math.abs(x) / config.height),
    ...d1.points.map(x => config.friction - Math.abs(x - b) / config.height));
  const frictionAfter = config.friction - Math.abs(d1.end.x - target) / config.height;
  const reachBefore = Math.min(...d0.points.map(x => reach - Math.abs(x)),
    ...d1.points.map(x => reach - Math.abs(x)));
  const reachAfter = Math.min(reach - Math.abs(d1.end.x - foot), reach - Math.abs(target - foot));
  const captureMargin = b - Math.abs(target - foot) - config.terminalMargin;
  return {
    xiTouch: sign * xiTouch, touchdownX: sign * d1.end.x, touchdownV: sign * d1.end.v,
    frictionMargin: Math.min(frictionBefore, frictionAfter),
    reachMargin: Math.min(reachBefore, reachAfter), captureMargin,
  };
}

function isValidMargins(m) {
  return m.frictionMargin >= -1e-10 && m.reachMargin >= -1e-10 && m.captureMargin >= -1e-10;
}

function actuatorPeak(config, position, duration, samples) {
  let peak = 0;
  let peakDemand = 0;
  let peakAvailable = 0;
  let peakSpeed = 0;
  let rms = 0;
  for (let i = 0; i < samples; i++) {
    const r = i / (samples - 1);
    const q = position / config.swingRadius * (10*r**3 - 15*r**4 + 6*r**5);
    const qd = position / config.swingRadius * (30*r**2 - 60*r**3 + 30*r**4) / duration;
    const qdd = position / config.swingRadius * (60*r - 180*r**2 + 120*r**3) / (duration * duration);
    const demand = (config.swingInertia + config.gearRatio ** 2 * config.rotorInertia) * qdd
      + config.swingDamping * qd + config.swingGravity * Math.sin(q);
    const available = config.efficiency * config.gearRatio * config.motorStall
      * Math.max(0, 1 - config.gearRatio * Math.abs(qd) / config.motorNoLoad);
    const utilization = available > 1e-12 ? Math.abs(demand) / available : (Math.abs(demand) < 1e-12 ? 0 : Number.MAX_VALUE);
    if (utilization > peak) { peak = utilization; peakDemand = demand; peakAvailable = available; }
    peakSpeed = Math.max(peakSpeed, Math.abs(qd));
    rms += demand * demand;
  }
  return { utilization: peak, peakDemand, peakAvailable, peakSpeed, rmsDemand: Math.sqrt(rms / samples) };
}

function candidateCapacity(config, duration, position, actuatorSamples) {
  const omega = Math.sqrt(G / config.height);
  const b = Math.min(config.footHalf, config.ankleTorque / (config.mass * G));
  const capacity = config.mass * omega * Math.exp(-omega * config.latency)
    * (b + (position - config.terminalMargin) * Math.exp(-omega * duration));
  if (!(capacity > 0)) return null;
  const actuator = actuatorPeak(config, position, duration, actuatorSamples);
  if (actuator.utilization > 1 + 1e-10) return null;
  const margins = candidateMargins(config, capacity, duration, position);
  if (isValidMargins(margins)) return { capacity, actuator, margins };
  // Guard-limited candidates use a finite impulse probe instead of assuming
  // that friction/reach feasibility is monotone in the push magnitude.
  for (let i = GUARD_IMPULSE_SAMPLES - 2; i >= 1; i--) {
    const tested = capacity * i / (GUARD_IMPULSE_SAMPLES - 1);
    const testedMargins = candidateMargins(config, tested, duration, position);
    if (isValidMargins(testedMargins)) return { capacity: tested, actuator, margins: testedMargins };
  }
  return null;
}

function stableConfigKey(config, grid) {
  return JSON.stringify([MODEL_VERSION, Object.keys(DEFAULT_CONFIG).sort().map(key => [key, config[key]]), grid]);
}

export function searchEnvelope(input = {}, options = {}) {
  const config = validateConfig(input);
  const grid = validateGrid(options, config.maxStep);
  const key = stableConfigKey(config, grid);
  if (ENVELOPE_CACHE.has(key)) return structuredClone(ENVELOPE_CACHE.get(key));
  const durations = durationGrid(grid.timeStep);
  const timeCount = durations.length;
  const positions = [];
  for (let p = grid.positionStep; p < config.maxStep - 1e-12; p += grid.positionStep) positions.push(p);
  positions.push(config.maxStep);
  const frontier = [];
  let evaluated = 0;
  for (let ti = 0; ti < timeCount; ti++) {
    const duration = durations[ti];
    let best = null;
    for (const position of positions) {
      evaluated++;
      const candidate = candidateCapacity(config, duration, position, grid.actuatorSamples);
      if (candidate && (!best || candidate.capacity > best.capacity)) {
        best = { duration, position, capacity: candidate.capacity,
          utilization: candidate.actuator.utilization,
          peakDemand: candidate.actuator.peakDemand, peakAvailable: candidate.actuator.peakAvailable,
          peakSpeed: candidate.actuator.peakSpeed, ...candidate.margins };
      }
    }
    if (best) frontier.push(best);
  }
  const best = frontier.reduce((winner, point) => !winner || point.capacity > winner.capacity ? point : winner, null);
  const result = {
    frontier,
    best,
    meta: { timeStep: grid.timeStep, positionStep: grid.positionStep, actuatorSamples: grid.actuatorSamples,
      guardImpulseSamples: GUARD_IMPULSE_SAMPLES, capacityProbeIntervals: GUARD_IMPULSE_SAMPLES - 1,
      timeCount, positionCount: positions.length, evaluated, domain: { duration: [0.12, 0.65], position: [positions[0] ?? null, config.maxStep] } },
  };
  ENVELOPE_CACHE.set(key, structuredClone(result));
  if (ENVELOPE_CACHE.size > CACHE_LIMIT) ENVELOPE_CACHE.delete(ENVELOPE_CACHE.keys().next().value);
  return result;
}

function hashConfig(config) {
  const text = `${MODEL_VERSION}|${JSON.stringify(Object.keys(DEFAULT_CONFIG).sort().map(key => [key, config[key]]))}`;
  let hash = 0xcbf29ce484222325n;
  for (let i = 0; i < text.length; i++) {
    hash ^= BigInt(text.charCodeAt(i));
    hash = BigInt.asUintN(64, hash * 0x100000001b3n);
  }
  return hash.toString(16).padStart(16, '0');
}

function bounded(value, lo, hi) { return Math.max(lo, Math.min(hi, value)); }

function swingShape(r) { return 10*r**3 - 15*r**4 + 6*r**5; }

function planCandidate(config, impulse, envelope, policy, grid) {
  const magnitude = Math.abs(impulse);
  const sign = Math.sign(impulse) || 1;
  const omega = Math.sqrt(G / config.height);
  const b = Math.min(config.footHalf, config.ankleTorque / (config.mass * G));
  const delayState = flow(0, magnitude / config.mass, 0, config.latency, omega);
  const touchdownState = flow(delayState.x, delayState.v, b, 0, omega);
  const anyInstantCp = touchdownState.x + touchdownState.v / omega;
  const ankleLimit = b - config.terminalMargin;
  const ankleMargins = {
    frictionMargin: config.friction - Math.abs(delayState.x - anyInstantCp) / config.height,
    reachMargin: Math.sqrt(config.legLength ** 2 - config.height ** 2) - Math.max(Math.abs(delayState.x), Math.abs(anyInstantCp)),
  };
  if (magnitude === 0 || (policy !== 'step-only' && Math.abs(anyInstantCp) <= ankleLimit + 1e-10
      && ankleMargins.frictionMargin >= -1e-10 && ankleMargins.reachMargin >= -1e-10)) {
    return { plan: { kind: 'ankle', duration: 0, position: 0, touchdown: config.latency,
      utilization: 0, capacity: config.mass * omega * b * Math.exp(-omega * config.latency) },
      captureCp: sign * anyInstantCp, envelope, examined: 0, certificate: true };
  }
  if (policy === 'ankle') return { plan: { kind: 'none', duration: 0, position: 0,
    touchdown: config.latency, utilization: 0, capacity: config.mass * omega * b * Math.exp(-omega * config.latency) },
    captureCp: sign * bounded(anyInstantCp, -b, b), envelope, examined: 0, certificate: false };

  const positions = [];
  for (let p = grid.positionStep; p < config.maxStep - 1e-12; p += grid.positionStep) positions.push(p);
  positions.push(config.maxStep);
  let examined = 0;
  const frontierRows = policy === 'fixed'
    ? envelope.frontier.filter(point => Math.abs(point.duration - 0.4) < 1e-9)
    : envelope.frontier;
  const durations = policy === 'fixed' ? [0.4] : durationGrid(grid.timeStep);
  for (const duration of durations) {
    const d1 = flow(delayState.x, delayState.v, b, duration, omega);
    const cp = d1.x + d1.v / omega;
    const sortedPositions = positions.slice().sort((a, b2) => Math.abs(a - cp) - Math.abs(b2 - cp) || a - b2);
    for (const position of sortedPositions) {
      if (Math.abs(cp - position) > b - config.terminalMargin + 1e-10) continue;
      examined++;
      const margins = candidateMargins(config, magnitude, duration, position);
      if (!isValidMargins(margins)) continue;
      const actuator = actuatorPeak(config, position, duration, 401);
      if (actuator.utilization > 1 + 1e-9) continue;
      return { plan: { kind: 'step', duration, position: sign * position,
        touchdown: config.latency + duration, utilization: actuator.utilization,
        capacity: magnitude }, captureCp: sign * cp, envelope, examined, certificate: true };
    }
  }
  // A failed search replays the envelope's maximum-capacity actuator-feasible
  // candidate; its support CoP is physically clipped and capture is not implied.
  const fallback = policy === 'fixed' ? frontierRows.reduce((best, point) => !best || point.capacity > best.capacity ? point : best, null) : envelope.best;
  if (!fallback) return { plan: { kind: 'none', duration: 0, position: 0, touchdown: config.latency,
    utilization: 0, capacity: 0 }, captureCp: sign * bounded(anyInstantCp, -b, b), envelope, examined, certificate: false };
  const failedMargins = candidateMargins(config, magnitude, fallback.duration, fallback.position);
  const failedActuator = actuatorPeak(config, fallback.position, fallback.duration, 401);
  return { plan: { kind: 'step', duration: fallback.duration, position: sign * fallback.position,
    touchdown: config.latency + fallback.duration, utilization: failedActuator.utilization,
    capacity: fallback.capacity }, captureCp: failedMargins.xiTouch, envelope, examined, certificate: false };
}

function rolloutState(config, impulse, plan, captureCp, time) {
  const omega = Math.sqrt(G / config.height);
  const sign = Math.sign(impulse) || 1;
  if (plan.kind === 'ankle' || plan.kind === 'none') {
    if (time < config.latency) return { ...flow(0, impulse / config.mass, 0, time, omega), cop: 0, stanceFoot: 0, swingFoot: 0, phase: 'latency', motor: null };
    const cop = plan.kind === 'ankle' ? captureCp : sign * Math.min(Math.abs(captureCp), Math.min(config.footHalf, config.ankleTorque / (config.mass * G)));
    const state = flow(0, impulse / config.mass, 0, config.latency, omega);
    return { ...flow(state.x, state.v, cop, time - config.latency, omega), cop, stanceFoot: 0,
      swingFoot: 0, phase: plan.kind === 'ankle' ? 'capture' : 'saturated', motor: null };
  }
  const duration = plan.duration;
  const touchdown = config.latency + duration;
  const foot = plan.position;
  const b = Math.min(config.footHalf, config.ankleTorque / (config.mass * G));
  const initial = impulse / config.mass;
  if (time < config.latency) return { ...flow(0, initial, 0, time, omega), cop: 0, stanceFoot: 0, swingFoot: 0, phase: 'latency', motor: null };
  const delay = flow(0, initial, 0, config.latency, omega);
  if (time < touchdown) {
    const elapsed = time - config.latency;
    const r = bounded(elapsed / duration, 0, 1);
    const swing = swingAt(config, foot, duration, elapsed);
    const state = flow(delay.x, delay.v, Math.sign(impulse || 1) * b, elapsed, omega);
    return { ...state, cop: Math.sign(impulse || 1) * b, stanceFoot: 0,
      swingFoot: Math.sign(foot) * Math.abs(foot) * swingShape(r),
      swingHeight: 0.06 * 16 * r*r*(1-r)*(1-r), phase: 'swing', motor: swing };
  }
  const landing = flow(delay.x, delay.v, Math.sign(impulse || 1) * b, duration, omega);
  const cp = landing.x + landing.v / omega;
  const within = Math.abs(cp - foot) <= b + 1e-10;
  const cop = within ? cp : bounded(cp, foot - b, foot + b);
  return { ...flow(landing.x, landing.v, cop, time - touchdown, omega), cop,
    stanceFoot: foot, swingFoot: foot, swingHeight: 0, phase: within ? 'capture' : 'saturated', motor: null };
}

function guardMargins(config, state) {
  const reach = Math.sqrt(config.legLength ** 2 - config.height ** 2);
  return { frictionMargin: config.friction - Math.abs(state.x - state.cop) / config.height,
    reachMargin: reach - Math.abs(state.x - state.stanceFoot) };
}

function firstGuardRoot(config, impulse, plan, captureCp, times) {
  const omega = Math.sqrt(G / config.height);
  const intervalState = (start, startTime, time) => ({
    ...flow(start.x, start.v, start.cop, time - startTime, omega),
    cop: start.cop,
    stanceFoot: start.stanceFoot,
  });
  const limitingConstraint = margins => margins.frictionMargin <= margins.reachMargin ? 'friction' : 'reach';

  for (let i = 1; i < times.length; i++) {
    const t0 = times[i - 1], t1 = times[i];
    const start = rolloutState(config, impulse, plan, captureCp, t0);
    const boundaries = [t0];
    const ratio = -start.v / (omega * (start.x - start.cop));
    const duration = t1 - t0;
    if (Math.abs(start.x - start.cop) > 1e-15 && Math.abs(ratio) < 1) {
      const local = Math.atanh(ratio) / omega;
      if (local > 0 && local < duration) boundaries.push(t0 + local);
    }
    boundaries.push(t1);

    // Check each monotone part with the phase active on its left side. In
    // particular, t1 at latency/touchdown must not substitute the new phase's
    // CoP or stance foot for the state immediately before the event.
    for (let j = 1; j < boundaries.length; j++) {
      const loTime = boundaries[j - 1], hiTime = boundaries[j];
      const loMargins = guardMargins(config, intervalState(start, t0, loTime));
      const hiMargins = guardMargins(config, intervalState(start, t0, hiTime));
      const valid = margins => Math.min(margins.frictionMargin, margins.reachMargin) >= -1e-12;
      if (valid(loMargins) && valid(hiMargins)) continue;
      if (!valid(loMargins)) {
        return { time: loTime, constraint: limitingConstraint(loMargins) };
      }
      let lo = loTime, hi = hiTime;
      for (let k = 0; k < 52; k++) {
        const testTime = (lo + hi) / 2;
        const margins = guardMargins(config, intervalState(start, t0, testTime));
        if (valid(margins)) lo = testTime;
        else hi = testTime;
      }
      const margins = guardMargins(config, intervalState(start, t0, hi));
      return { time: lo, constraint: limitingConstraint(margins) };
    }
  }
  return null;
}

function traceMinimumGuards(config, impulse, plan, captureCp, times) {
  const omega = Math.sqrt(G / config.height);
  let friction = Number.POSITIVE_INFINITY;
  let reach = Number.POSITIVE_INFINITY;
  const include = (x, cop, foot) => {
    friction = Math.min(friction, config.friction - Math.abs(x - cop) / config.height);
    reach = Math.min(reach, Math.sqrt(config.legLength ** 2 - config.height ** 2) - Math.abs(x - foot));
  };
  for (let i = 0; i < times.length; i++) {
    const t0 = times[i];
    const initial = rolloutState(config, impulse, plan, captureCp, t0);
    include(initial.x, initial.cop, initial.stanceFoot);
    if (i === times.length - 1) continue;
    const duration = times[i + 1] - t0;
    const end = flow(initial.x, initial.v, initial.cop, duration, omega);
    include(end.x, initial.cop, initial.stanceFoot);
    const ratio = -initial.v / (omega * (initial.x - initial.cop));
    if (Math.abs(initial.x - initial.cop) > 1e-15 && Math.abs(ratio) < 1) {
      const local = Math.atanh(ratio) / omega;
      if (local > 0 && local < duration) {
        const extreme = flow(initial.x, initial.v, initial.cop, local, omega);
        include(extreme.x, initial.cop, initial.stanceFoot);
      }
    }
  }
  return { friction, reach };
}

export function solve(input = {}, options = {}) {
  const config = validateConfig(input);
  const omega = Math.sqrt(G / config.height);
  const b = Math.min(config.footHalf, config.ankleTorque / (config.mass * G));
  const grid = validateGrid({ timeStep: 0.005, positionStep: 0.005, actuatorSamples: 401, ...options }, config.maxStep);
  const envelope = searchEnvelope(config, grid);
  const selection = planCandidate(config, config.impulse, envelope, config.policy, grid);
  const plan = selection.plan;
  const captureCp = selection.captureCp;
  const ideal = { instantBound: config.mass * omega * Math.max(0, b + config.maxStep - config.terminalMargin),
    ankleBound: config.mass * omega * b * Math.exp(-omega * config.latency) };
  const times = new Set([0, config.horizon, config.latency]);
  for (let t = config.dt; t < config.horizon; t += config.dt) times.add(Number(t.toFixed(12)));
  if (plan.kind !== 'none' && plan.kind !== 'ankle') times.add(plan.touchdown);
  const ordered = [...times].filter(t => t >= 0 && t <= config.horizon + 1e-12).sort((a, b2) => a - b2);
  const guard = firstGuardRoot(config, config.impulse, plan, captureCp, ordered);
  const terminalTime = guard ? guard.time : config.horizon;
  const sampleTimes = ordered.filter(t => t <= terminalTime + 1e-12);
  if (!sampleTimes.some(t => Math.abs(t - terminalTime) < 1e-12)) sampleTimes.push(terminalTime);
  sampleTimes.sort((a, b2) => a - b2);
  const samples = sampleTimes.map(t => {
    const state = rolloutState(config, config.impulse, plan, captureCp, t);
    const guards = guardMargins(config, state);
    const motor = state.motor;
    const fx = config.mass * omega ** 2 * (state.x - state.cop);
    const fz = config.mass * G;
    return { t, x: state.x, v: state.v, xi: state.x + state.v / omega,
      copCommand: state.cop, cop: state.cop, stanceFoot: state.stanceFoot,
      swingFoot: state.swingFoot, swingHeight: state.swingHeight ?? 0, phase: state.phase,
      ankleMoment: config.mass * G * (state.cop - state.stanceFoot), fx, fz,
      frictionMargin: guards.frictionMargin, reachMargin: guards.reachMargin,
      captureMargin: b - Math.abs(state.x + state.v / omega - state.stanceFoot),
      motorRequired: motor?.demand ?? 0, motorAvailable: motor?.available ?? 0,
      motorSpeed: motor?.motorSpeed ?? 0, motorUtilization: motor?.utilization ?? 0 };
  });
  const atTouch = plan.kind === 'step' ? rolloutState(config, config.impulse, plan, captureCp, plan.touchdown) : null;
  const terminalMargin = atTouch ? b - Math.abs(atTouch.x + atTouch.v / omega - plan.position) - config.terminalMargin
    : b - Math.abs(captureCp);
  const touchdownReplayed = plan.kind !== 'step' || plan.touchdown <= terminalTime + 1e-12;
  const certificate = selection.certificate && terminalMargin >= -1e-9 && !guard && touchdownReplayed;
  let settledAt = null;
  let left = 0;
  let outsideThresholdCount = 0;
  for (let i = 0; i < samples.length; i++) {
    const current = samples[i];
    if (Math.abs(current.v) >= 0.005 || Math.abs(current.x - current.cop) >= 0.002) outsideThresholdCount++;
    while (left <= i && samples[left].t < current.t - 0.2 - 1e-12) {
      const old = samples[left];
      if (Math.abs(old.v) >= 0.005 || Math.abs(old.x - old.cop) >= 0.002) outsideThresholdCount--;
      left++;
    }
    if (current.t >= 0.2 && current.t - samples[left].t >= 0.2 - 1e-12 && outsideThresholdCount === 0) {
      settledAt = current;
      break;
    }
  }
  const settled = Boolean(certificate && settledAt && terminalTime >= 0.2);
  const events = [{ id: 'impulse-0', t: 0, type: 'impulse', label: 'Impulse applied',
    detail: `${config.impulse} N·s at t=0 s`, constraint: null }];
  if (config.latency > 0 && config.latency <= terminalTime + 1e-12) events.push({ id: 'reaction', t: config.latency, type: 'reaction', label: 'Reaction delay ends',
    detail: `${config.latency} s`, constraint: null });
  if (plan.kind === 'step' && plan.touchdown <= terminalTime + 1e-12) {
    events.push({ id: 'touchdown', t: plan.touchdown, type: 'touchdown', label: 'Foot contact exchange',
      detail: `t=${plan.touchdown} s; position ${plan.position} m; CoM position/velocity continuous`, constraint: null });
    events.push({ id: 'capture-result', t: plan.touchdown, type: certificate ? 'capture' : 'no-certificate',
      label: certificate ? 'Terminal capture certified' : 'No one-step capture certificate',
      detail: `t=${plan.touchdown} s; capture margin ${terminalMargin} m`, constraint: certificate ? null : 'capture' });
  } else if (plan.kind === 'step' && !certificate) {
    const guardStoppedReplay = Boolean(guard);
    events.push({ id: 'capture-result', t: terminalTime, type: 'no-certificate',
      label: guardStoppedReplay ? 'Planned capture not replayed before validity guard' : 'Planned capture not replayed within horizon',
      detail: guardStoppedReplay
        ? `validity boundary at ${terminalTime} s precedes planned touchdown ${plan.touchdown} s; touchdown not replayed`
        : `horizon ${terminalTime} s ends before planned touchdown ${plan.touchdown} s; touchdown not replayed`,
      constraint: guardStoppedReplay ? guard.constraint : 'horizon' });
  } else if (!certificate && plan.kind !== 'step' && config.latency <= terminalTime + 1e-12) {
    events.push({ id: 'capture-result', t: config.latency, type: 'no-certificate', label: 'No ankle-only capture certificate',
      detail: `t=${config.latency} s; ankle bound ${ideal.ankleBound} N·s`, constraint: 'capture' });
  }
  if (guard) events.push({ id: 'model-invalid', t: guard.time, type: 'model-invalid', label: 'Reduced-order validity guard reached',
    detail: `t=${guard.time} s; ${guard.constraint} constraint boundary; no physical fall simulated`, constraint: guard.constraint });
  if (settled) events.push({ id: 'settled', t: settledAt.t, type: 'settled', label: 'Settled threshold held',
    detail: `t=${settledAt.t} s; within configured velocity/position thresholds`, constraint: null });
  const guardMinimum = traceMinimumGuards(config, config.impulse, plan, captureCp, sampleTimes);
  const run = { id: `fallline-${hashConfig(config)}`, modelVersion: MODEL_VERSION, config,
    status: guard ? 'model-invalid' : (certificate ? 'captured' : 'no-certificate'),
    certificate, settled, terminalTime,
    plan: { kind: plan.kind, duration: plan.duration, position: plan.position,
      touchdown: plan.touchdown, utilization: plan.utilization, capacity: plan.capacity },
    ideal,
    search: { timeStep: grid.timeStep, positionStep: grid.positionStep, actuatorSamples: grid.actuatorSamples,
      guardImpulseSamples: envelope.meta.guardImpulseSamples, capacityProbeIntervals: envelope.meta.capacityProbeIntervals,
      timeCount: envelope.meta.timeCount, positionCount: envelope.meta.positionCount,
      evaluated: envelope.meta.evaluated, planCandidates: selection.examined },
    summary: { captureMargin: terminalMargin, peakMotorUtilization: plan.utilization,
      minFrictionMargin: guardMinimum.friction, minReachMargin: guardMinimum.reach },
    samples, events };
  return run;
}

export function findRepair(input = {}, options = { kind: 'gear' }) {
  const config = validateConfig(input);
  if (options === null || typeof options !== 'object' || Array.isArray(options)) throw new TypeError('repair options must be an object');
  for (const key of Object.keys(options)) if (key !== 'kind') throw new TypeError(`unknown repair option: ${key}`);
  const kind = options.kind ?? 'gear';
  if (!['gear', 'latency'].includes(kind)) throw new RangeError(`invalid repair kind: ${kind}`);
  const baseRun = solve(config);
  if (baseRun.certificate) {
    return { kind, found: true, config, run: baseRun, changed: [],
      search: { domain: kind === 'gear' ? { gearRatio: [4, 48] } : { latency: [0, config.latency] },
        cost: kind === 'gear' ? 'absolute integer gear-ratio change' : 'latency reduction in seconds',
        resolution: kind === 'gear' ? { gearRatio: 1 } : { latency: 0.005 }, evaluated: 0, attempts: [] } };
  }
  const field = kind === 'gear' ? 'gearRatio' : 'latency';
  const candidates = kind === 'gear'
    ? Array.from({ length: 45 }, (_, i) => i + 4).filter(value => value !== config.gearRatio)
      .sort((a, b) => Math.abs(a - config.gearRatio) - Math.abs(b - config.gearRatio) || a - b)
    : (() => {
      const values = [];
      for (let value = config.latency - 0.005; value > 1e-12; value -= 0.005) values.push(Number(value.toFixed(12)));
      if (config.latency > 0) values.push(0);
      return values;
    })();
  const attempts = [];
  for (const value of candidates) {
    const candidateConfig = { ...config, [field]: value };
    let candidateRun;
    try { candidateRun = solve(candidateConfig); }
    catch (error) {
      attempts.push({ candidate: value, found: false, outcome: 'invalid', detail: String(error.message) });
      continue;
    }
    const found = candidateRun.certificate && candidateRun.status === 'captured';
    attempts.push({ candidate: value, found, outcome: found ? 'captured' : candidateRun.status });
    if (found) {
      return { kind, found: true, config: candidateConfig, run: candidateRun,
        changed: [{ field, before: config[field], after: value }],
        search: { domain: kind === 'gear' ? { gearRatio: [4, 48] } : { latency: [0, config.latency] },
          cost: kind === 'gear' ? 'absolute integer gear-ratio change' : 'latency reduction in seconds',
          resolution: kind === 'gear' ? { gearRatio: 1 } : { latency: 0.005 }, evaluated: attempts.length, attempts } };
    }
  }
  return { kind, found: false, config: null, run: null, changed: [],
    search: { domain: kind === 'gear' ? { gearRatio: [4, 48] } : { latency: [0, config.latency] },
      cost: kind === 'gear' ? 'absolute integer gear-ratio change' : 'latency reduction in seconds',
      resolution: kind === 'gear' ? { gearRatio: 1 } : { latency: 0.005 }, evaluated: attempts.length, attempts } };
}

export function sampleRun(run, time) {
  if (!run || !Array.isArray(run.samples) || run.samples.length === 0) throw new TypeError('run must contain samples');
  if (!Number.isFinite(time)) throw new TypeError('time must be finite');
  const target = bounded(time, 0, run.terminalTime);
  let low = 0, high = run.samples.length - 1;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (run.samples[mid].t <= target) low = mid;
    else high = mid - 1;
  }
  return run.samples[low];
}

export function flow(x, v, u, dt, omega) {
  for (const [name, value] of Object.entries({ x, v, u, dt, omega })) {
    if (!Number.isFinite(value)) throw new TypeError(`${name} must be finite`);
  }
  if (dt < 0 || omega <= 0) throw new RangeError('dt must be nonnegative and omega positive');
  const wdt = omega * dt;
  const c = Math.cosh(wdt);
  const s = Math.sinh(wdt);
  const result = {
    x: u + (x - u) * c + (v / omega) * s,
    v: omega * (x - u) * s + v * c,
  };
  if (!Number.isFinite(result.x) || !Number.isFinite(result.v)) throw new RangeError('flow result is not finite');
  return result;
}
