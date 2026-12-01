const finite = (value) => Number.isFinite(value);

export function getRunEndTime(run) {
  if (!run) return 0;
  if (finite(run.terminalTime)) return Math.max(0, run.terminalTime);
  const samples = Array.isArray(run.samples) ? run.samples : [];
  const last = samples.at(-1)?.t;
  return finite(last) ? Math.max(0, last) : 0;
}

function sortedEvents(run) {
  return (Array.isArray(run?.events) ? run.events : [])
    .filter((event) => finite(event.t))
    .slice()
    .sort((a, b) => a.t - b.t);
}

function initialEvent(run) {
  const events = sortedEvents(run);
  return events.find((event) => /limit|violation|no-certificate|model-invalid|friction|reach/i.test(`${event.type ?? ''} ${event.constraint ?? ''}`)) ?? null;
}

export function sampleIndexAt(run, time) {
  const samples = Array.isArray(run?.samples) ? run.samples : [];
  if (!samples.length) return -1;
  let low = 0;
  let high = samples.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (samples[mid].t <= time) low = mid + 1;
    else high = mid;
  }
  return Math.max(0, low - 1);
}

function nearestEvent(run, time) {
  return sortedEvents(run).find((event) => event.t === time) ?? null;
}

export function createReplayState({ baseline, trial = null, renderMode = 'webgl' }) {
  const first = initialEvent(baseline);
  const currentTime = first ? Math.min(getRunEndTime(baseline), Math.max(0, first.t)) : 0;
  return {
    baseline,
    trial,
    currentTime,
    playing: false,
    dirty: false,
    draftConfig: baseline?.config ? structuredClone(baseline.config) : null,
    selectedEventId: first?.id ?? null,
    selectedSampleIndex: sampleIndexAt(baseline, currentTime),
    activeView: 'a',
    renderMode,
  };
}

export function selectTime(state, requestedTime) {
  const upper = Math.max(getRunEndTime(state.baseline), getRunEndTime(state.trial));
  const currentTime = finite(requestedTime) ? Math.min(upper, Math.max(0, requestedTime)) : state.currentTime;
  const event = nearestEvent(state.baseline, currentTime);
  return {
    ...state,
    currentTime,
    playing: false,
    selectedEventId: event?.id ?? null,
    selectedSampleIndex: sampleIndexAt(state.baseline, currentTime),
  };
}

export function stepTime(state, direction) {
  const samples = Array.isArray(state.baseline?.samples) ? state.baseline.samples : [];
  if (!samples.length) return { ...state, playing: false };
  const index = Math.max(0, Math.min(samples.length - 1, sampleIndexAt(state.baseline, state.currentTime) + Math.sign(direction)));
  return selectTime(state, samples[index].t);
}

export function seekEvent(state, eventId) {
  const event = sortedEvents(state.baseline).find((item) => item.id === eventId);
  return event ? { ...selectTime(state, event.t), selectedEventId: event.id } : state;
}

function adjacentEvent(state, direction) {
  const events = sortedEvents(state.baseline);
  if (!events.length) return state;
  const selected = events.findIndex((event) => event.id === state.selectedEventId);
  const index = selected >= 0
    ? Math.max(0, Math.min(events.length - 1, selected + direction))
    : direction > 0
      ? events.findIndex((event) => event.t > state.currentTime)
      : events.findLastIndex((event) => event.t < state.currentTime);
  return index < 0 ? state : seekEvent(state, events[index].id);
}

export const nextEvent = (state) => adjacentEvent(state, 1);
export const previousEvent = (state) => adjacentEvent(state, -1);

export function createRequestGate() {
  let generation = 0;
  let identity = null;
  return {
    begin(nextIdentity) {
      generation += 1;
      identity = nextIdentity;
      return Object.freeze({ generation, identity });
    },
    accepts(request) {
      return Boolean(request && request.generation === generation && request.identity === identity);
    },
    invalidate() {
      generation += 1;
      identity = null;
    },
    get generation() { return generation; },
  };
}

export function changedFields(before = {}, after = {}) {
  const keys = new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})]);
  return [...keys]
    .filter((field) => !Object.is(before?.[field], after?.[field]))
    .sort()
    .map((field) => ({ field, before: before?.[field] ?? null, after: after?.[field] ?? null }));
}

export function markDraft(state, draftConfig) {
  return {
    ...state,
    draftConfig: structuredClone(draftConfig),
    dirty: changedFields(state.baseline?.config, draftConfig).length > 0,
  };
}

export function discardDraft(state) {
  return {
    ...state,
    draftConfig: state.baseline?.config ? structuredClone(state.baseline.config) : null,
    dirty: false,
  };
}
