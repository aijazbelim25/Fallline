import * as THREE from 'three';
import { animate, engine } from 'animejs';
import { DEFAULT_CONFIG, MODEL_VERSION, sampleRun } from '../core/model.mjs';
import { compute } from '../client.mjs';
import { createReplayState, createRequestGate, changedFields, discardDraft, getRunEndTime, markDraft, nextEvent, previousEvent, sampleIndexAt, seekEvent, selectTime, stepTime } from './state.mjs';
import { displayValue, downloadName, downloadText, runToCsv, runToJson } from './export.mjs';
import { createPresentationMotion } from './presentation-motion.mjs';
import { createRecoveryTrace } from './recovery-trace.mjs';
import challengeHeatmap from '../evaluation/challenge-heatmap.json';
import './styles.css';

const CASES = Object.freeze({
  challenge: { title: 'Same push. Can a gear change recover balance?', description: 'A 23.2 N·s forward push hits the center of mass at t = 0 s. Plate A (12:1 baseline) fails to certify a one-step recovery; Plate B (15:1 gear ratio) completes a 0.33 s step and settles.', impulse: 23.2 },
  gentle: { title: 'Gentle impulse', description: 'A smaller positive impulse tests whether the declared controller family can settle without changing model assumptions.', impulse: 10.5 },
  negative: { title: 'Negative impulse', description: 'The mirrored negative impulse checks the same controller family in the opposite sagittal direction.', impulse: -23.2 },
  quiet: { title: 'Zero impulse', description: 'No external impulse is applied; the zero-input episode checks the declared upright equilibrium.', impulse: 0 },
});
const PARAMETERS = [
  { key: 'gearRatio', range: '#param-gearRatio', number: '#param-gearRatio-number', decimals: 0, description: 'Equivalent actuator gear ratio assumption.' },
  { key: 'latency', range: '#param-latency', number: '#param-latency-number', decimals: 3, description: 'Controller reaction delay in seconds.' },
  { key: 'impulse', range: '#param-impulse', number: '#param-impulse-number', decimals: 1, description: 'Signed center-of-mass impulse in newton-seconds.' },
];
const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const el = (id) => document.getElementById(id);
const forced2D = new URLSearchParams(location.search).get('renderer') === '2d';
const fmt = (value, digits = 3) => Number.isFinite(value) ? new Intl.NumberFormat('en-US', { maximumFractionDigits: digits }).format(value) : 'Unavailable';
const safe = (value) => Number.isFinite(value) ? value : null;

const ui = {
  caseId: 'challenge',
  baseline: null,
  trial: null,
  repair: null,
  replay: null,
  draft: { ...DEFAULT_CONFIG },
  selectedMechanism: 'balance',
  selectedEventOverride: null,
  playbackRate: 1,
  lastFrame: 0,
  playbackResumePending: false,
  raf: 0,
  requestGate: createRequestGate(),
  pending: false,
  reduced: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  userReduced: false,
  renderMode: 'webgl',
  renderer: null,
  context2d: null,
  camera: null,
  cameraMix: { value: 0 },
  evidenceCache: { baseline: null, trial: null, sampleA: -1, sampleB: -1, eventId: null },
  evidenceExtents: null,
  traceController: null,
  sceneBounds: null,
  scene: null,
  robotA: null,
  robotB: null,
  motion: null,
  motionController: null,
  tableRows: [],
  selectedHeatmapKey: '15:0.07',
  autoLoop: false,
  pointerParallax: { x: 0, y: 0 },
};

function effectiveReducedMotion() { return ui.reduced || ui.userReduced; }
ui.motionController = createPresentationMotion({ animate, isReduced: effectiveReducedMotion, documentRef: document });
function setAnnouncement(text) { el('announcement').textContent = text; }
function activeConfig() { return ui.draft; }
function identityFor(config, action) { return `${action}:${JSON.stringify(config)}`; }
function setStatus(text, state = 'pending') {
  const sceneStatus = el('scene-status');
  const changed = sceneStatus.textContent !== text;
  sceneStatus.textContent = text;
  const badge = el('run-status');
  const previousBadge = badge.textContent;
  badge.textContent = state === 'captured' ? 'Certified' : state === 'fell' ? 'No certificate' : state === 'guard' ? 'Guard stop' : state === 'invalid' ? 'Error' : state === 'busy' ? 'Computing' : state === 'none' ? 'No run' : 'Pending';
  badge.className = `result-mark result-mark-${state === 'guard' ? 'invalid' : state}`;
  if ((changed || previousBadge !== badge.textContent) && !effectiveReducedMotion()) {
    ui.motionController.play('status', badge, { opacity: [0.45, 1], translateY: [-3, 0], duration: 180, ease: 'outQuad' });
  }
}
function setBusy(busy, label = 'Computing locally…') {
  ui.pending = busy;
  el('scene-status').textContent = busy ? label : el('scene-status').textContent;
  for (const id of ['run-trial', 'repair-gear', 'repair-latency']) el(id).disabled = busy || (id === 'run-trial' && !ui.replay?.dirty);
  for (const field of PARAMETERS) { $(field.range).disabled = busy; $(field.number).disabled = busy; }
  if (busy) setStatus(label, 'busy');
}

function sampleFor(run, time) {
  if (!run) return null;
  try {
    const sampled = sampleRun(run, time);
    if (sampled && typeof sampled === 'object') return sampled.sample ?? sampled;
  } catch (error) {
    console.error('Run sampling failed', error);
  }
  return null;
}
function runLabel(run) {
  if (!run) return 'No run';
  if (run.status === 'model-invalid') return `Validity guard stop · ${fmt(getRunEndTime(run), 3)} s`;
  if (run.certificate) return 'Certified under declared model';
  if (run.status === 'no-certificate') return 'No certificate in declared search';
  return String(run.status ?? 'Unresolved');
}
function outcomeClass(run) {
  if (!run) return 'pending';
  if (run.status === 'model-invalid') return 'guard';
  return run.certificate ? 'captured' : 'fell';
}
function eventDescription(run, event) {
  if (!event) return '';
  const type = `${event.type ?? ''} ${event.constraint ?? ''}`.toLowerCase();
  if (/friction/.test(type)) return 'The reported friction margin reached its model boundary.';
  if (/reach/.test(type)) return 'The reported landing reach margin reached its model boundary.';
  if (/motor|ankle|torque|moment/.test(type)) return 'The equivalent ankle moment or motor channel reached its reported limit.';
  if (/touchdown/.test(type)) return 'The swing foot reached its recorded touchdown event.';
  if (/no-certificate/.test(type)) return 'No plan in the declared search returned a capture certificate.';
  if (/capture|settled/.test(type)) return 'The run recorded a capture or settled event under the declared model.';
  if (/invalid/.test(type)) return 'The model reported an invalid run; inspect the event and configuration.';
  return event.label ? `${event.label} · ${event.detail ?? 'recorded event'}` : 'A recorded event is selected.';
}
function firstReportedEvent(run) {
  return (run?.events ?? []).find((event) => /limit|violation|no-certificate|model-invalid|friction|reach/i.test(`${event.type ?? ''} ${event.constraint ?? ''}`)) ?? run?.events?.[0] ?? null;
}

async function request(action, config, options = {}, label = 'Computing locally…') {
  const token = ui.requestGate.begin(identityFor(config, action));
  setBusy(true, label);
  try {
    const result = await compute(action, structuredClone(config), options);
    if (!ui.requestGate.accepts(token)) return null;
    return result;
  } catch (error) {
    if (!ui.requestGate.accepts(token)) return null;
    ui.pending = false;
    showError(error);
    return null;
  } finally {
    if (ui.requestGate.accepts(token)) {
      ui.pending = false;
      updateActionAvailability();
    }
  }
}
function showError(error) {
  setStatus('Run failed · no result replaced', 'invalid');
  el('causal-sentence').textContent = error?.message || 'The computation failed. The previous run remains available.';
  setAnnouncement(`Run failed: ${error?.message || 'unknown worker error'}`);
}
function updateActionAvailability() {
  const busy = ui.pending;
  el('case-select').disabled = busy;
  for (const field of PARAMETERS) { $(field.range).disabled = busy; $(field.number).disabled = busy; }
  el('run-trial').disabled = busy || !ui.replay?.dirty || !validDraft();
  el('repair-gear').disabled = busy || !ui.baseline || !validDraft();
  el('repair-latency').disabled = busy || !ui.baseline || !validDraft();
}
function tactile(target) {
  if (!target || effectiveReducedMotion()) return;
  const key = `tactile:${target.id || target.dataset.mechanism || target.textContent.trim()}`;
  ui.motionController.play(key, target, { scale: [1, .965, 1], duration: 170, ease: 'outQuad' });
}
function revealRunEntry() {
  const targets = [$('.specimen-head'), el('scene-stage'), $('.evidence-margin'), $('.transport')].filter(Boolean);
  if (!targets.length || effectiveReducedMotion() || document.hidden) {
    for (const target of targets) { target.style.opacity = ''; target.style.transform = ''; }
    return;
  }
  for (const target of targets) {
    target.style.opacity = '0';
    target.style.transform = 'translateY(8px)';
  }
  requestAnimationFrame(() => {
    if (document.hidden || effectiveReducedMotion()) {
      for (const target of targets) { target.style.opacity = ''; target.style.transform = ''; }
      return;
    }
    ui.motionController.play('run-entry', targets, {
      opacity: [0, 1],
      translateY: [8, 0],
      delay: (_value, index) => index * 38,
      duration: 300,
      ease: 'outCubic',
      onComplete: () => targets.forEach((target) => { target.style.opacity = ''; target.style.transform = ''; }),
    });
  });
}

function clearRunView() {
  el('case-run-id').textContent = 'Computing run';
  el('causal-sentence').textContent = 'Computing the selected configuration; no previous outcome is shown as current.';
  for (const id of ['ledger-capture-value', 'ledger-motor-value', 'ledger-friction-value', 'ledger-reach-value']) el(id).textContent = 'Unavailable';
  for (const row of $$('.budget-svg-holder')) row.remove();
  el('event-list').replaceChildren();
  el('timeline-axis').replaceChildren(); el('timeline-a').replaceChildren(); el('timeline-b').replaceChildren();
  const tbody = $('#sample-table tbody'); tbody.replaceChildren();
  const row = document.createElement('tr'), cell = document.createElement('td');
  cell.colSpan = 10; cell.className = 'empty-cell'; cell.textContent = 'Waiting for a real worker result.'; row.append(cell); tbody.append(row);
  el('sample-count').textContent = 'No run';
  ui.traceController?.destroy();
  ui.traceController = null;
  el('evidence-trace')?.remove();
  scheduleDraw();
}

async function loadCase(caseId) {
  if (!(caseId in CASES)) return;
  cancelMotion();
  ui.caseId = caseId;
  const preset = CASES[caseId];
  const config = { ...DEFAULT_CONFIG, impulse: preset.impulse };
  ui.draft = { ...config };
  ui.baseline = null;
  ui.trial = null;
  ui.repair = null;
  ui.replay = null;
  ui.selectedEventOverride = null;
  el('case-heading').textContent = preset.title;
  el('case-description').textContent = preset.description;
  const divergenceBar = el('divergence-bar');
  if (divergenceBar) divergenceBar.hidden = caseId !== 'challenge';
  el('stale-banner').hidden = true;
  el('trial-scene-tag').hidden = true;
  el('timeline-b-row').hidden = true;
  el('scene-stage').dataset.mode = 'single';
  clearRunView();
  syncParameterControls(config);
  setStatus('Computing the selected local case…', 'busy');
  const run = await request('solve', config, {}, 'Computing local run…');
  if (!run) return;
  if (run.config && JSON.stringify(run.config) !== JSON.stringify(config)) {
    showError(new Error('Worker returned a run for a different configuration.'));
    return;
  }
  if (caseId === 'challenge') {
    const trialConfig = { ...config, gearRatio: 15 };
    const trialRun = await request('solve', trialConfig, {}, 'Computing 15:1 comparison…');
    ui.baseline = run;
    ui.draft = structuredClone(run.config ?? config);
    if (trialRun && trialRun.config) {
      ui.trial = trialRun;
      ui.repair = { kind: 'gear', found: true, config: trialRun.config, run: trialRun, changed: [{ field: 'gearRatio', before: config.gearRatio, after: 15 }] };
      ui.replay = createReplayState({ baseline: run, trial: trialRun, renderMode: ui.renderMode });
      el('trial-scene-tag').hidden = false;
      el('timeline-b-row').hidden = false;
      el('scene-stage').dataset.mode = 'comparison';
      syncParameterControls(ui.draft);
      updateAll();
      revealRunEntry();
      revealComparison();
      setAnnouncement(`${preset.title} Synchronized 12:1 baseline vs 15:1 gear repair loaded.`);
      if (!navigator.webdriver && !effectiveReducedMotion()) {
        ui.autoLoop = true;
        ui.replay = selectTime(ui.replay, 0);
        updateAll();
        startPlayback();
      }
      return;
    }
    ui.replay = createReplayState({ baseline: run, renderMode: ui.renderMode });
    syncParameterControls(ui.draft);
    updateAll();
    revealRunEntry();
    setAnnouncement(`${preset.title} computed. ${runLabel(run)}.`);
    return;
  }
  ui.baseline = run;
  ui.draft = structuredClone(run.config ?? config);
  ui.replay = createReplayState({ baseline: run, renderMode: ui.renderMode });
  syncParameterControls(ui.draft);
  updateAll();
  revealRunEntry();
  setAnnouncement(`${preset.title} computed. ${runLabel(run)}.`);
}

function validDraft() {
  for (const field of PARAMETERS) {
    const value = Number($(field.number).value);
    const input = $(field.number);
    if (input.value.trim() === '' || !Number.isFinite(value) || value < Number(input.min) || value > Number(input.max)) return false;
  }
  return true;
}
function readDraftControls() {
  cancelMotion();
  const next = { ...ui.draft };
  for (const field of PARAMETERS) {
    const value = Number($(field.number).value);
    if (Number.isFinite(value)) next[field.key] = value;
  }
  ui.draft = next;
  if (ui.replay) ui.replay = markDraft(ui.replay, next);
  const dirty = ui.replay?.dirty ?? false;
  el('stale-banner').hidden = !dirty;
  el('changed-assumptions').textContent = dirty
    ? changedFields(ui.baseline?.config, next).map((item) => `${item.field}: ${fmt(item.before, 4)} → ${fmt(item.after, 4)}`).join(' · ')
    : 'No changed assumptions.';
  el('run-trial').disabled = !dirty || !validDraft() || ui.pending;
  updateActionAvailability();
  scheduleDraw();
}
function syncParameterControls(config) {
  if (!config) return;
  for (const field of PARAMETERS) {
    const value = config[field.key];
    $(field.range).value = String(value);
    $(field.number).value = String(value);
    $(field.number).setAttribute('aria-invalid', 'false');
  }
  if (ui.replay) {
    ui.replay = markDraft(ui.replay, config);
    ui.replay = discardDraft(ui.replay);
  }
  el('stale-banner').hidden = true;
  el('changed-assumptions').textContent = 'No changed assumptions.';
  updateActionAvailability();
}
function wireParam(field) {
  const range = $(field.range);
  const number = $(field.number);
  range.addEventListener('input', () => {
    number.value = range.value;
    number.setAttribute('aria-invalid', 'false');
    readDraftControls();
  });
  number.addEventListener('input', () => {
    const valid = number.value.trim() !== '' && Number.isFinite(Number(number.value)) && Number(number.value) >= Number(number.min) && Number(number.value) <= Number(number.max);
    number.setAttribute('aria-invalid', String(!valid));
    if (valid) {
      range.value = String(Math.min(Number(range.max), Math.max(Number(range.min), Number(number.value))));
      readDraftControls();
    } else {
      cancelMotion();
      stopPlayback();
      if (ui.replay) ui.replay = { ...ui.replay, dirty: true };
      el('run-trial').disabled = true;
      el('stale-banner').hidden = false;
      el('changed-assumptions').textContent = 'Invalid draft value. Correct it or discard; the recorded run is unchanged.';
      updateActionAvailability();
    }
  });
  number.addEventListener('change', () => {
    if (number.value.trim() === '' || !Number.isFinite(Number(number.value))) number.value = String(ui.draft[field.key]);
  });
}

async function runTrial() {
  if (!validDraft() || ui.pending || !ui.baseline) return;
  const config = structuredClone(ui.draft);
  const result = await request('solve', config, {}, 'Running actual trial…');
  if (!result) return;
  if (result.config && JSON.stringify(result.config) !== JSON.stringify(config)) {
    showError(new Error('Worker returned a trial for a different configuration.'));
    return;
  }
  ui.trial = result;
  ui.repair = null;
  ui.replay = { ...ui.replay, trial: result, dirty: false, draftConfig: structuredClone(config), playing: false };
  el('stale-banner').hidden = true;
  const first = firstReportedEvent(result);
  if (first) ui.replay = selectTime(ui.replay, first.t);
  updateAll();
  revealComparison();
  setAnnouncement(`Trial computed. ${runLabel(result)}. A and B use the shared replay time.`);
}

async function runRepair(kind) {
  if (ui.pending || !ui.baseline || !validDraft()) return;
  const source = structuredClone(ui.baseline.config ?? ui.draft);
  ui.trial = null;
  ui.repair = null;
  const result = await request('repair', source, { kind }, `Searching verified ${kind} candidates…`);
  if (!result) return;
  ui.repair = result;
  if (!result.found || !result.run || !result.config) {
    el('causal-sentence').textContent = `No successful ${kind} candidate was found in the declared finite search.`;
    setStatus('No repair found in searched domain', 'fell');
    setAnnouncement(`No verified ${kind} repair was found in the declared candidate domain.`);
    updateProvenance(ui.baseline);
    return;
  }
  ui.trial = result.run;
  ui.draft = structuredClone(result.config);
  ui.replay = { ...ui.replay, trial: result.run, playing: false };
  syncParameterControls(ui.draft);
  const first = firstReportedEvent(result.run);
  if (first) ui.replay = selectTime(ui.replay, first.t);
  updateAll();
  revealComparison();
  const changeText = (result.changed ?? []).map((item) => `${item.field} ${fmt(item.before, 4)} → ${fmt(item.after, 4)}`).join(', ');
  el('causal-sentence').textContent = `${kind === 'gear' ? 'Gear' : 'Latency'} candidate verified: ${changeText || 'configuration changed'}. ${result.search?.evaluated ?? 0} candidates tested in the declared order; baseline impulse preserved.`;
  setAnnouncement(`Verified ${kind} repair found. Evaluator returned an actual run.`);
}

function discardChanges() {
  if (!ui.baseline) return;
  ui.draft = structuredClone(ui.baseline.config);
  ui.replay = discardDraft(ui.replay ?? createReplayState({ baseline: ui.baseline }));
  syncParameterControls(ui.draft);
  updateAll();
}

function setTime(value) {
  if (!ui.replay) return;
  cancelMotion();
  stopPlayback();
  ui.replay = selectTime(ui.replay, Number(value));
  ui.selectedEventOverride = null;
  updateTimeControls();
  updateEvidence();
  highlightSampleRow();
  scheduleDraw();
}
function updateTimeControls() {
  if (!ui.replay || !ui.baseline) return;
  const maxTime = Math.max(getRunEndTime(ui.baseline), getRunEndTime(ui.trial));
  const time = Math.min(maxTime, ui.replay.currentTime);
  el('time').max = String(maxTime || 1);
  el('time').value = String(time);
  el('time-input').max = String(maxTime);
  el('time-input').value = fmt(time, 3);
  el('time').setAttribute('aria-valuetext', `${fmt(time, 3)} seconds${ui.replay.selectedEventId ? `, ${selectedEvent()?.label ?? 'event selected'}` : ''}`);
  el('time-end-label').textContent = `End ${fmt(maxTime, 3)} s`;
  el('time-range-end').textContent = `${fmt(maxTime, 3)} s`;
  el('scene-time-readout').textContent = `t = ${fmt(time, 3)} s`;
  ui.traceController?.setTime(time);
  const event = selectedEvent();
  el('time-event-label').textContent = event ? `${event.label ?? event.type} · ${fmt(event.t, 3)} s` : 'No event selected';
  for (const track of [el('timeline-a'), el('timeline-b')]) track.style.setProperty('--needle', `${maxTime ? time / maxTime * 100 : 0}%`);
  const divCue = el('divergence-cue');
  if (divCue?.classList) divCue.classList.toggle('is-pulsing', !effectiveReducedMotion() && Math.abs(time - 0.07) < 0.04);
}
function selectedEvent() {
  if (ui.selectedEventOverride && ui.selectedEventOverride.t === ui.replay?.currentTime) return ui.selectedEventOverride;
  return ui.baseline?.events?.find((event) => event.id === ui.replay?.selectedEventId) ?? null;
}
function selectedSample(run = ui.baseline) { return sampleFor(run, ui.replay?.currentTime ?? 0); }
function setEvent(event) {
  if (!ui.replay || !event) return;
  cancelMotion();
  stopPlayback();
  ui.selectedEventOverride = event;
  ui.replay = selectTime(ui.replay, event.t);
  updateAll();
  setAnnouncement(`Selected event ${event.label ?? event.type} at ${fmt(event.t, 3)} seconds.`);
}
function moveEvent(direction) {
  if (!ui.replay) return;
  const state = direction > 0 ? nextEvent(ui.replay) : previousEvent(ui.replay);
  const event = ui.baseline?.events?.find((item) => item.id === state.selectedEventId);
  if (event) setEvent(event);
}

function updateAll() {
  if (!ui.baseline || !ui.replay) return;
  updateHeader();
  updateOutcome();
  updateTimeControls();
  renderTimeline();
  updateEventList();
  updateEvidence();
  updateSampleTable();
  updateProvenance(ui.trial ?? ui.baseline);
  updateDrawer();
  scheduleDraw();
}
function updateHeader() {
  el('case-run-id').textContent = `Run ${ui.baseline.id ?? 'available'}`;
  el('model-version').textContent = ui.baseline.modelVersion ?? MODEL_VERSION;
  el('provenance-model').textContent = ui.baseline.modelVersion ?? MODEL_VERSION;
  setStatus(ui.trial ? `A: ${runLabel(ui.baseline)} · B: ${runLabel(ui.trial)}` : runLabel(ui.baseline), outcomeClass(ui.trial ?? ui.baseline));
  updateExportLabels();
}
function updateExportLabels() {
  const label = ui.trial && ui.replay?.activeView === 'b' ? 'B / Trial' : 'A / Baseline';
  el('export-json').textContent = `${label} JSON`;
  el('export-csv').textContent = `${label} CSV`;
}
function updateOutcome() {
  const run = ui.trial ?? ui.baseline;
  const event = firstReportedEvent(run);
  el('causal-sentence').textContent = event ? eventDescription(run, event) : run.certificate ? 'No modeled limit was crossed in the reported interval.' : 'No reported limit event is available; inspect the model outcome and run horizon.';
}
function updateProvenance(run) {
  if (!run) return;
  const config = run.config ?? ui.draft;
  el('provenance-run').textContent = `${run === ui.trial ? 'B / Trial' : 'A / Baseline'} · ${run.id}`;
  el('provenance-model').textContent = run.modelVersion ?? MODEL_VERSION;
  el('provenance-policy').textContent = config.policy ?? 'Unavailable';
  const search = run.search;
  el('provenance-search').textContent = search ? `dt ${fmt(search.timeStep, 4)} s · dx ${fmt(search.positionStep, 4)} m · ${search.actuatorSamples ?? 'Unavailable'} actuator samples` : 'Unavailable';
  el('provenance-certificate').textContent = run.certificate === true ? 'Yes · declared model only' : run.certificate === false ? 'No · finite search class' : 'Unavailable';
  el('drawer-config').textContent = Object.entries(config).map(([key, value]) => `${key}=${typeof value === 'number' ? fmt(value, 5) : value}`).join(' · ');
  el('drawer-sampling').textContent = search ? `${fmt(search.timeStep, 5)} s time · ${fmt(search.positionStep, 5)} m position` : 'Unavailable';
}

function marginSvg(label, entries, extent) {
  const x0 = 145, half = 118, rowHeight = 19;
  const available = entries.filter((entry) => Number.isFinite(entry.value));
  if (!available.length) return `<svg class="budget-svg" viewBox="0 0 280 22" role="img" aria-label="${label}: unavailable"><text x="8" y="15" fill="#54686a" font-size="11">Unavailable</text></svg>`;
  const rows = entries.map((entry, index) => {
    const y = 3 + index * rowHeight;
    if (!Number.isFinite(entry.value)) return `<text x="2" y="${y + 12}" fill="#54686a" font-size="9">${entry.name} unavailable</text>`;
    const width = Math.min(half, Math.abs(entry.value) / extent * half);
    const start = entry.value >= 0 ? x0 : x0 - width;
    const color = entry.value < 0 ? '#b23b31' : entry.color;
    return `<text x="2" y="${y + 11}" fill="#54686a" font-size="9">${entry.name}</text><line x1="${x0-half}" y1="${y+7}" x2="${x0+half}" y2="${y+7}" stroke="#758681" stroke-width="1"/><rect x="${start}" y="${y+2}" width="${width}" height="10" fill="${color}"/><line x1="${x0}" y1="${y}" x2="${x0}" y2="${y+14}" stroke="#18292c" stroke-width="1"/>`;
  }).join('');
  const accessible = entries.map((entry) => `${entry.name} ${Number.isFinite(entry.value) ? fmt(entry.value, 4) : 'unavailable'}`).join('; ');
  return `<svg class="budget-svg" viewBox="0 0 280 ${Math.max(22, 5 + entries.length * rowHeight)}" role="img" aria-label="${label}: ${accessible}">${rows}</svg>`;
}
function motorSvg(entries, extent) {
  const x0 = 34, width = 224, rowHeight = 21;
  const rows = entries.map((entry, index) => {
    const y = 3 + index * rowHeight;
    if (!Number.isFinite(entry.demand) && !Number.isFinite(entry.available)) return `<text x="2" y="${y + 12}" fill="#54686a" font-size="9">${entry.name} unavailable</text>`;
    const demandWidth = Number.isFinite(entry.demand) ? Math.min(width, Math.max(0, entry.demand) / extent * width) : 0;
    const availableWidth = Number.isFinite(entry.available) ? Math.min(width, Math.max(0, entry.available) / extent * width) : 0;
    const unmet = Number.isFinite(entry.demand) && Number.isFinite(entry.available) && entry.demand > entry.available;
    const demand = Number.isFinite(entry.demand) ? `<rect x="${x0}" y="${y+4}" width="${demandWidth}" height="11" fill="none" stroke="#18292c" stroke-width="1"/>` : '';
    const avail = Number.isFinite(entry.available) ? `<rect x="${x0}" y="${y+7}" width="${availableWidth}" height="5" fill="${entry.color}"/>` : '';
    const cap = Number.isFinite(entry.available) ? `<line x1="${x0+availableWidth}" y1="${y+1}" x2="${x0+availableWidth}" y2="${y+18}" stroke="#b23b31" stroke-width="1.5"/>` : '';
    const over = unmet ? `<rect x="${x0+availableWidth}" y="${y+4}" width="${Math.max(0,demandWidth-availableWidth)}" height="11" fill="url(#unmet-hatch)" stroke="#b23b31" stroke-width=".5"/>` : '';
    return `<text x="2" y="${y+12}" fill="#54686a" font-size="9">${entry.name}</text>${demand}${avail}${cap}${over}`;
  }).join('');
  const accessible = entries.map((entry) => `${entry.name}, demand ${Number.isFinite(entry.demand) ? fmt(entry.demand, 4) : 'unavailable'}, available ${Number.isFinite(entry.available) ? fmt(entry.available, 4) : 'unavailable'}`).join('; ');
  return `<svg class="budget-svg" viewBox="0 0 280 ${Math.max(24, 5 + entries.length * rowHeight)}" role="img" aria-label="Equivalent motor demand and available limit: ${accessible}"><defs><pattern id="unmet-hatch" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line y2="4" stroke="#b23b31" stroke-width="1"/></pattern></defs>${rows}</svg>`;
}

function metricExtent(key, fallback = 1) {
  if (ui.evidenceExtents?.baseline !== ui.baseline || ui.evidenceExtents?.trial !== ui.trial) {
    const values = {};
    for (const name of ['captureMargin', 'motorRequired', 'motorAvailable', 'frictionMargin', 'reachMargin']) {
      values[name] = Math.max(0, ...[ui.baseline, ui.trial].filter(Boolean).flatMap((candidate) => (candidate.samples ?? []).map((sample) => sample[name]).filter(Number.isFinite).map(Math.abs)));
    }
    ui.evidenceExtents = { baseline: ui.baseline, trial: ui.trial, values };
  }
  return Math.max(fallback, ui.evidenceExtents.values[key] ?? 0);
}
function updateEvidence() {
  const run = ui.baseline;
  if (!run || !ui.replay) return;
  const sampleA = sampleIndexAt(run, ui.replay.currentTime);
  const sampleB = ui.trial ? sampleIndexAt(ui.trial, ui.replay.currentTime) : -1;
  const eventId = selectedEvent()?.id ?? null;
  const cached = ui.evidenceCache;
  if (cached.baseline === ui.baseline && cached.trial === ui.trial && cached.sampleA === sampleA && cached.sampleB === sampleB && cached.eventId === eventId) return;
  ui.evidenceCache = { baseline: ui.baseline, trial: ui.trial, sampleA, sampleB, eventId };
  const sample = selectedSample(run);
  if (!sample) return;
  const trialSample = selectedSample(ui.trial);
  const current = { a: sample, b: trialSample };
  const capture = safe(sample.captureMargin);
  const motorDemand = safe(sample.motorRequired);
  const motorAvailable = safe(sample.motorAvailable);
  const friction = safe(sample.frictionMargin);
  const reach = safe(sample.reachMargin);
  const pairedText = (key, unit) => {
    const a = safe(current.a?.[key]); const b = safe(current.b?.[key]);
    return ui.trial ? `A ${displayValue(a)} · B ${displayValue(b)} ${unit}` : displayValue(a, unit);
  };
  el('ledger-capture-value').textContent = pairedText('captureMargin', 'm');
  el('ledger-capture-unit').textContent = 'support reserve · certificate adds 5 mm inset';
  const motorText = row => !row ? 'Unavailable' : row.phase !== 'swing' ? 'Inactive outside swing' : `${displayValue(row.motorRequired)} / ${displayValue(row.motorAvailable)} N·m`;
  el('ledger-motor-value').textContent = ui.trial ? `A ${motorText(current.a)} · B ${motorText(current.b)}` : motorText(sample);
  el('ledger-friction-value').textContent = pairedText('frictionMargin', 'μ margin');
  el('ledger-friction-value').classList.toggle('is-limit', friction !== null && friction < 0);
  el('ledger-reach-value').textContent = pairedText('reachMargin', 'm');
  el('ledger-reach-value').classList.toggle('is-limit', reach !== null && reach < 0);
  const event = selectedEvent();
  el('selection-note').textContent = event ? `${event.label ?? event.type} · ${event.detail ?? event.constraint ?? 'recorded event'} · ${fmt(event.t, 3)} s` : `Sample at ${fmt(sample.t, 3)} s · ${sample.phase ?? 'phase unavailable'}`;
  const pair = (key) => [
    { name: 'A', value: safe(current.a?.[key]), color: '#1d6370' },
    ...(ui.trial ? [{ name: 'B', value: safe(current.b?.[key]), color: '#18292c' }] : []),
  ];
  const motorPair = [
    { name: 'A', demand: safe(current.a?.motorRequired), available: safe(current.a?.motorAvailable), color: '#1d6370' },
    ...(ui.trial ? [{ name: 'B', demand: safe(current.b?.motorRequired), available: safe(current.b?.motorAvailable), color: '#18292c' }] : []),
  ];
  for (const row of $$('.ledger-row')) {
    const name = row.dataset.lens;
    const metric = name === 'balance' ? 'captureMargin' : name === 'friction' ? 'frictionMargin' : 'reachMargin';
    const extent = metricExtent(metric, metric === 'reachMargin' ? .01 : .001);
    let svg = row.querySelector('.budget-svg-holder');
    if (!svg) { svg = document.createElement('span'); svg.className = 'budget-svg-holder'; row.append(svg); }
    svg.innerHTML = name === 'torque' ? motorSvg(motorPair, metricExtent('motorRequired', metricExtent('motorAvailable', .001))) : marginSvg(row.querySelector('dt').textContent, pair(metric), extent);
  }
  updateTrace(run);
}
function updateTrace() {
  let trace = el('evidence-trace');
  if (!trace) {
    trace = document.createElement('section');
    trace.id = 'evidence-trace';
    trace.className = 'evidence-trace';
    trace.innerHTML = '<div class="subhead-row"><h3>Recorded CoM trace</h3><span class="micro-label">signed x(t)</span></div><svg id="trace-svg"></svg><p class="micro-copy">Hover previews. Click or use arrow keys to seek recorded samples.</p>';
    $('.evidence-margin').insertBefore(trace, $('.mechanisms'));
  }
  if (!ui.traceController) {
    ui.traceController = createRecoveryTrace(el('trace-svg'), {
      onSeek: setTime,
      reducedMotion: effectiveReducedMotion,
    });
  }
  ui.traceController.setRuns({ baseline: ui.baseline, trial: ui.trial });
  ui.traceController.setTime(ui.replay?.currentTime ?? 0);
}

function renderTimeline() {
  const runs = [[ui.baseline, el('timeline-a')], [ui.trial, el('timeline-b')]];
  const maxTime = Math.max(...runs.map(([run]) => getRunEndTime(run)));
  const axis = el('timeline-axis');
  axis.innerHTML = '';
  for (let n = 0; n <= 4; n += 1) {
    const tick = document.createElement('span');
    tick.className = 'axis-label'; tick.style.left = `${n * 25}%`;
    tick.textContent = `${fmt(maxTime * n / 4, 2)} s`;
    axis.append(tick);
  }
  for (const [run, track] of runs) {
    track.replaceChildren();
    if (!run) continue;
    track.style.setProperty('--needle', `${maxTime ? ui.replay.currentTime / maxTime * 100 : 0}%`);
    for (const event of run.events ?? []) {
      const button = document.createElement('button');
      button.type = 'button'; button.className = `event-block ${/impulse|settled|capture/i.test(`${event.type ?? ''}`) ? 'event-neutral' : ''} ${event.id === ui.replay.selectedEventId ? 'is-selected' : ''}`;
      button.style.setProperty('--left', `${maxTime ? event.t / maxTime * 100 : 0}%`);
      button.style.setProperty('--width', '2px');
      button.setAttribute('aria-label', `${run === ui.baseline ? 'Baseline' : 'Trial'} event: ${event.label ?? event.type}, ${fmt(event.t, 3)} seconds`);
      button.title = `${event.label ?? event.type} · ${fmt(event.t, 3)} s`;
      button.addEventListener('click', () => setEvent(event));
      track.append(button);
    }
  }
  el('timeline-b-row').hidden = !ui.trial;
  el('comparison-views').hidden = !ui.trial;
  if (!ui.trial) {
    el('scene-chrome-top').classList.remove('is-hidden-mobile');
    el('trial-scene-tag').classList.remove('is-selected-mobile');
    for (const radio of $$('input[name="active-view"]')) radio.checked = radio.value === 'a';
  }
}
function updateEventList() {
  const list = el('event-list');
  const focusedId = list.contains(document.activeElement) ? document.activeElement.dataset.eventId : null;
  list.replaceChildren();
  const events = ui.baseline?.events ?? [];
  if (!events.length) {
    const note = document.createElement('span'); note.className = 'micro-label'; note.textContent = 'No events reported'; list.append(note); return;
  }
  for (const event of events) {
    const button = document.createElement('button');
    button.type = 'button'; button.className = `event-item ${event.id === ui.replay.selectedEventId ? 'is-selected' : ''}`;
    button.dataset.eventId = event.id;
    button.setAttribute('aria-pressed', String(event.id === ui.replay.selectedEventId));
    const time = document.createElement('span'); time.className = 'event-time'; time.textContent = `${fmt(event.t, 3)} s`;
    button.append(time, document.createTextNode(event.label ?? event.type ?? 'Event'));
    button.addEventListener('click', () => setEvent(event));
    list.append(button);
  }
  if (focusedId) [...list.children].find(button => button.dataset.eventId === focusedId)?.focus({ preventScroll: true });
}
function updateSampleTable() {
  const tbody = $('#sample-table tbody');
  const activeRow = tbody.contains(document.activeElement) ? document.activeElement : null;
  const activeIndex = activeRow ? [...tbody.children].indexOf(activeRow) : -1;
  tbody.replaceChildren();
  const samples = ui.baseline?.samples ?? [];
  el('sample-count').textContent = samples.length ? `${samples.length} recorded samples` : 'No run';
  if (!samples.length) {
    const row = document.createElement('tr'); const cell = document.createElement('td');
    cell.colSpan = 10; cell.className = 'empty-cell'; cell.textContent = 'No recorded samples.'; row.append(cell); tbody.append(row); return;
  }
  const center = sampleIndexAt(ui.baseline, ui.replay.currentTime);
  const focusIndex = activeIndex >= 0 ? activeIndex : center;
  const rows = [];
  samples.forEach((sample, index) => {
    const row = document.createElement('tr');
    row.className = index === center ? 'is-current' : '';
    row.tabIndex = index === focusIndex ? 0 : -1;
    row.setAttribute('aria-label', `Seek to sample at ${fmt(sample.t, 4)} seconds`);
    const values = [sample.t, sample.x, sample.v, sample.phase, sample.ankleMoment, sample.motorRequired, sample.motorAvailable, sample.frictionMargin, sample.reachMargin, sample.captureMargin];
    for (const [position, value] of values.entries()) {
      const cell = document.createElement('td');
      cell.textContent = typeof value === 'number' ? fmt(value, position === 0 ? 4 : 5) : value == null ? 'Unavailable' : String(value);
      row.append(cell);
    }
    tbody.append(row);
    rows.push(row);
  });
  ui.tableRows = rows;
  if (activeIndex >= 0) rows[activeIndex]?.focus({ preventScroll: true });
}
function focusSampleRow(index, { seek = false } = {}) {
  const rows = [...$('#sample-table tbody').querySelectorAll('tr')];
  if (!rows.length) return;
  const next = Math.max(0, Math.min(rows.length - 1, index));
  rows.forEach((row, rowIndex) => { row.tabIndex = rowIndex === next ? 0 : -1; });
  rows[next].focus({ preventScroll: true });
  if (seek && ui.baseline?.samples?.[next]) setTime(ui.baseline.samples[next].t);
}
function highlightSampleRow() {
  const tbody = $('#sample-table tbody');
  const center = sampleIndexAt(ui.baseline, ui.replay?.currentTime ?? 0);
  for (const [index, row] of [...tbody.children].entries()) row.classList.toggle('is-current', index === center);
}

function revealComparison() {
  el('trial-scene-tag').hidden = false;
  el('scene-stage').dataset.mode = 'comparison';
  el('timeline-b-row').hidden = false;
  const stage = el('scene-stage');
  const from = effectiveReducedMotion() ? 0 : 1;
  stage.style.setProperty('--comparison-mask', `${from * 50}%`);
  if (effectiveReducedMotion()) {
    stage.style.setProperty('--comparison-mask', '0%');
  } else {
    cancelMotion();
    const progress = { value: 0 };
    ui.motion = ui.motionController.play('comparison', progress, { value: 1, duration: 320, ease: 'outCubic', onUpdate: () => stage.style.setProperty('--comparison-mask', `${(1 - progress.value) * 50}%`) });
  }
  scheduleDraw();
}
function cancelMotion({ draw = true } = {}) {
  ui.motionController.completeAll();
  ui.traceController?.finishPresentation();
  ui.motion = null;
  if (draw) scheduleDraw();
}
function openLeaf(open) {
  const leaf = el('intervention-leaf');
  const button = el('intervention-toggle');
  if (open) {
    leaf.hidden = false;
    button.setAttribute('aria-expanded', 'true'); button.innerHTML = 'Close leaf <span aria-hidden="true">↙</span>';
    if (!effectiveReducedMotion()) {
      leaf.style.height = '0px'; leaf.style.opacity = '0';
      requestAnimationFrame(() => {
        if (leaf.hidden) return;
        cancelMotion();
        if (document.hidden || effectiveReducedMotion()) { leaf.style.height = 'auto'; leaf.style.opacity = '1'; return; }
        ui.motion = ui.motionController.play('disclosure', leaf, { height: `${leaf.scrollHeight}px`, opacity: [0, 1], duration: 220, ease: 'outCubic', onComplete: () => { leaf.style.height = 'auto'; leaf.style.opacity = '1'; } });
      });
    } else { leaf.style.height = 'auto'; leaf.style.opacity = '1'; }
  } else {
    button.setAttribute('aria-expanded', 'false'); button.innerHTML = 'Open leaf <span aria-hidden="true">↗</span>';
    leaf.hidden = true; leaf.style.height = ''; leaf.style.opacity = '';
  }
}

function toggleModelDrawer(open) {
  const drawer = el('model-drawer');
  if (open === !drawer.hidden) return;
  if (open) {
    ui.modelBackground = [...document.body.children]
      .filter(node => node !== drawer && node.tagName !== 'SCRIPT' && node.id !== 'announcement')
      .map(node => ({ node, inert: node.inert }));
    ui.modelPreviousOverflow = document.body.style.overflow;
    drawer.hidden = false;
    for (const { node } of ui.modelBackground) node.inert = true;
    document.body.style.overflow = 'hidden';
  } else {
    drawer.hidden = true;
    for (const { node, inert } of ui.modelBackground ?? []) node.inert = inert;
    ui.modelBackground = null;
    document.body.style.overflow = ui.modelPreviousOverflow ?? '';
  }
  el('model-details').setAttribute('aria-expanded', String(open));
  if (open) el('model-close').focus(); else el('model-details').focus();
}
function updateDrawer() { updateProvenance(ui.trial ?? ui.baseline); }

function createRobot(color = '#18292c', trial = false) {
  const group = new THREE.Group();
  const material = new THREE.MeshStandardMaterial({ color: trial ? '#7ed5d0' : '#d8d1c1', roughness: 0.88, metalness: 0.04 });
  const shellMat = new THREE.MeshStandardMaterial({ color: trial ? '#b7e7df' : '#f1eadb', roughness: 0.72, metalness: 0.02 });
  const jointMat = new THREE.MeshStandardMaterial({ color: trial ? '#7ed5d0' : '#a4aea7', roughness: 0.63, metalness: 0.24 });
  const footMat = new THREE.MeshStandardMaterial({ color: trial ? '#345e61' : '#525d5a', roughness: 0.9, metalness: 0.05 });
  const sphere = (radius, mat, position, scale = null) => {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 20, 16), mat);
    mesh.position.set(...position); if (scale) mesh.scale.set(...scale); group.add(mesh); return mesh;
  };
  const box = (size, mat, position) => { const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), mat); mesh.position.set(...position); group.add(mesh); return mesh; };
  const bone = (radius, mat) => { const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius * .74, radius, 1, 16), mat); group.add(mesh); return mesh; };
  const pose = (mesh, start, end) => {
    const a = new THREE.Vector3(...start), b = new THREE.Vector3(...end), d = new THREE.Vector3().subVectors(b, a);
    mesh.position.copy(a).add(b).multiplyScalar(.5); mesh.scale.set(1, d.length(), 1); mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  };
  const pelvis = box([.34, .19, .3], shellMat, [0, 0, 0]);
  pelvis.userData.isShell = true;
  box([.4, .38, .28], shellMat, [0, .28, 0]);
  const torso = box([.27, .44, .23], material, [0, .61, 0]);
  const torsoPanel = box([.275, .30, .235], shellMat, [0, .63, 0]); torsoPanel.userData.isShell = true;
  sphere(.045, jointMat, [0, .88, 0]);
  const parts = [];
  for (const side of [-1, 1]) {
    const z = side * .115;
    const hip = [0, 0, z], knee = [0, -.34, z], ankle = [0, -.68, z];
    const thigh = bone(.072, material); pose(thigh, hip, knee);
    const shin = bone(.052, material); pose(shin, knee, ankle);
    sphere(.062, jointMat, hip);
    const kneeJoint = sphere(.052, jointMat, knee);
    const ankleJoint = sphere(.045, jointMat, ankle);
    const foot = box([.28, .07, .20], footMat, [.04, -.72, z]);
    const footLink = new THREE.Group(); group.add(footLink);
    parts.push({ side, z, thigh, shin, knee: kneeJoint, ankle: ankleJoint, foot, footLink });
  }
  const com = sphere(.025, new THREE.MeshBasicMaterial({ color: trial ? '#34D399' : '#FAFAFA' }), [0, 0, .19]);
  const cop = sphere(.017, new THREE.MeshBasicMaterial({ color: '#D92626' }), [0, -.7, .16]);
  const icp = sphere(.019, new THREE.MeshBasicMaterial({ color: '#FBBF24' }), [0, -.7, .18]);
  icp.scale.set(1.25, .45, 1.25);
  const impulseArrow = new THREE.Group();
  const arrowMat = new THREE.MeshBasicMaterial({ color: '#D92626' });
  const arrowShaft = new THREE.Mesh(new THREE.CylinderGeometry(.011, .011, .28, 12), arrowMat);
  arrowShaft.rotation.z = Math.PI / 2; arrowShaft.position.set(-.18, 0, .2);
  const arrowCone = new THREE.Mesh(new THREE.ConeGeometry(.028, .07, 14), arrowMat);
  arrowCone.rotation.z = -Math.PI / 2; arrowCone.position.set(-.03, 0, .2);
  impulseArrow.add(arrowShaft, arrowCone);
  group.add(impulseArrow);
  const grfMat = new THREE.LineBasicMaterial({ color: trial ? '#34D399' : '#FAFAFA', transparent: true, opacity: .88 });
  const grfRibbon = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, .5, 0)]), grfMat);
  const support = box([1, .012, .25], new THREE.MeshBasicMaterial({ color: trial ? '#34D399' : '#A1A1AA', transparent: true, opacity: .72 }), [0, -.7, 0]);
  const trace = (color, opacity = .55) => new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color, transparent: true, opacity }));
  const comTrace = trace(trial ? '#34D399' : '#E4E4E7', .92);
  const copTrace = trace('#D92626', .82);
  const burstCount = 28;
  const burstGeo = new THREE.BufferGeometry();
  const burstPos = new Float32Array(burstCount * 3);
  const burstVel = [];
  for (let i = 0; i < burstCount; i++) {
    const angle = (i / burstCount) * Math.PI * 2;
    const speed = 0.65 + (i % 5) * 0.28;
    burstVel.push([Math.cos(angle) * speed, Math.sin(angle) * speed * 0.65, ((i % 3) - 1) * 0.25]);
  }
  burstGeo.setAttribute('position', new THREE.BufferAttribute(burstPos, 3));
  const impulseBurst = new THREE.Points(burstGeo, new THREE.PointsMaterial({ color: '#D92626', size: 0.032, transparent: true, opacity: 0.9 }));
  group.add(impulseBurst);
  const root = new THREE.Group(); root.add(group);
  const traceGroup = new THREE.Group(); traceGroup.add(comTrace, copTrace, grfRibbon); root.add(traceGroup);
  group.traverse((node) => { if (node.isMesh) node.castShadow = true; });
  return { root, group, shell: torsoPanel, parts, pelvis, com, cop, icp, impulseArrow, impulseBurst, burstVel, grfRibbon, support, traceGroup, comTrace, copTrace, traceRun: null, traceCopSamples: [], traceCopPrefix: [] };
}
function updateRobot(robot, run, time, selectedLens) {
  if (!robot || !run) { if (robot) robot.root.visible = false; return; }
  const sample = sampleFor(run, time);
  if (!sample || !Number.isFinite(sample.x)) { robot.root.visible = false; return; }
  robot.root.visible = true;
  const config = run.config ?? DEFAULT_CONFIG;
  const h = Number.isFinite(config.height) ? config.height : DEFAULT_CONFIG.height;
  const hipY = h;
  robot.root.position.set(sample.x, hipY, 0);
  robot.group.position.set(0, 0, 0);
  robot.traceGroup.position.set(-sample.x, -hipY, 0);
  const stance = Number.isFinite(sample.stanceFoot) ? sample.stanceFoot : 0;
  const swing = Number.isFinite(sample.swingFoot) ? sample.swingFoot : stance;
  const swingLift = Number.isFinite(sample.swingHeight) ? sample.swingHeight : 0;
  for (const part of robot.parts) {
    const isSwing = part.side > 0 && time < (run.plan?.touchdown ?? Infinity);
    const footX = part.side > 0 ? swing : 0;
    const footY = isSwing ? swingLift : 0;
    const relativeX = footX - sample.x;
    const hip = [0, 0, part.z];
    const ankle = [relativeX, footY + .07 - hipY, part.z];
    const distance = Math.hypot(ankle[0], ankle[1]);
    const bend = .5 * Math.sqrt(Math.max(0, config.legLength ** 2 - distance ** 2));
    const knee = [ankle[0] / 2 - ankle[1] * bend / (distance || 1), ankle[1] / 2 + ankle[0] * bend / (distance || 1), part.z];
    part.thigh.position.set(knee[0] / 2, knee[1] / 2, part.z);
    part.thigh.scale.y = Math.hypot(knee[0], knee[1]);
    part.thigh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(knee[0], knee[1], 0).normalize());
    part.shin.position.set((knee[0] + ankle[0]) / 2, (knee[1] + ankle[1]) / 2, part.z);
    part.shin.scale.y = Math.hypot(ankle[0] - knee[0], ankle[1] - knee[1]);
    part.shin.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(ankle[0] - knee[0], ankle[1] - knee[1], 0).normalize());
    part.knee.position.set(knee[0], knee[1], part.z);
    part.ankle.position.set(...ankle);
    part.foot.position.set(relativeX, footY - hipY + .035, part.z);
    part.foot.scale.x = 2 * config.footHalf / .28;
    part.foot.material.color.set(isSwing ? '#526c6c' : '#253b3e');
  }
  robot.support.position.set(stance - sample.x, .005 - hipY, 0);
  robot.support.scale.x = 2 * config.footHalf;
  robot.cop.position.set(sample.cop - sample.x, .02 - hipY, .16);
  const xi = Number.isFinite(sample.xi) ? sample.xi : sample.x;
  robot.icp.position.set(xi - sample.x, .018 - hipY, .18);
  const imp = config.impulse ?? 0;
  const showImpulse = Math.abs(imp) > 0.05 && time <= 0.14;
  robot.impulseArrow.visible = showImpulse;
  if (showImpulse) {
    const dir = imp >= 0 ? 1 : -1;
    robot.impulseArrow.scale.set(dir * Math.min(1.4, Math.max(0.55, Math.abs(imp) / 23.2)), 1, 1);
  }
  if (robot.impulseBurst) {
    const showBurst = !effectiveReducedMotion() && Math.abs(imp) > 0.1 && time >= 0 && time <= 0.55;
    robot.impulseBurst.visible = showBurst;
    if (showBurst) {
      const posAttr = robot.impulseBurst.geometry.getAttribute('position');
      const dir = imp >= 0 ? 1 : -1;
      for (let i = 0; i < robot.burstVel.length; i++) {
        const [vx, vy, vz] = robot.burstVel[i];
        posAttr.setXYZ(i, (Math.abs(vx) * dir * 0.45 + vx * 0.25) * time, vy * time, 0.19 + vz * time);
      }
      posAttr.needsUpdate = true;
      robot.impulseBurst.material.opacity = Math.max(0, 0.95 * (1 - time / 0.55));
    }
  }
  if (robot.grfRibbon) {
    const copX = Number.isFinite(sample.cop) ? sample.cop : stance;
    const fx = Number.isFinite(sample.fx) ? sample.fx : 0;
    const fz = Number.isFinite(sample.fz) ? sample.fz : (config.mass * 9.81);
    const scale = 0.72 / Math.max(1, config.mass * 9.81);
    const tipX = copX + fx * scale;
    const tipY = Math.max(0.05, fz * scale);
    robot.grfRibbon.geometry.setFromPoints([
      new THREE.Vector3(copX, 0.015, 0.17),
      new THREE.Vector3(tipX, tipY, 0.17),
    ]);
    const fm = Number.isFinite(sample.frictionMargin) ? sample.frictionMargin : 1;
    robot.grfRibbon.material.color.set(fm < 0.08 ? '#D92626' : (robot === ui.robotB ? '#34D399' : '#FAFAFA'));
  }
  if (robot.traceRun !== run) {
    const traceSamples = (run.samples ?? []).filter((candidate) => Number.isFinite(candidate.x));
    robot.traceCopSamples = (run.samples ?? []).filter((candidate) => Number.isFinite(candidate.cop));
    let copCount = 0;
    robot.traceCopPrefix = (run.samples ?? []).map((candidate) => { if (Number.isFinite(candidate.cop)) copCount += 1; return copCount; });
    robot.comTrace.geometry.dispose();
    robot.comTrace.geometry = new THREE.BufferGeometry().setFromPoints(traceSamples.map((candidate) => new THREE.Vector3(candidate.x, hipY, .19)));
    robot.copTrace.geometry.dispose();
    robot.copTrace.geometry = new THREE.BufferGeometry().setFromPoints(robot.traceCopSamples.map((candidate) => new THREE.Vector3(candidate.cop, .02, .16)));
    robot.traceRun = run;
  }
  const traceIndex = sampleIndexAt(run, time);
  robot.comTrace.geometry.setDrawRange(0, Math.max(0, traceIndex + 1));
  const copCount = robot.traceCopPrefix[traceIndex] ?? 0;
  robot.copTrace.geometry.setDrawRange(0, copCount);
  const highlight = selectedLens === 'torque' ? '#A1A1AA' : robot === ui.robotB ? '#0B7A53' : '#3F3F46';
  robot.pelvis.material.color.set(highlight);
  robot.shell.material.color.set(selectedLens === 'torque' ? '#FDECEC' : robot === ui.robotB ? '#A7F3D0' : '#F4F4F6');
}
function sceneRunBounds() {
  if (ui.sceneBounds?.baseline === ui.baseline && ui.sceneBounds?.trial === ui.trial) return ui.sceneBounds;
  const runs = [ui.baseline, ui.trial].filter(Boolean);
  const positions = runs.flatMap((run) => (run.samples ?? []).flatMap((sample) => [sample.x, sample.stanceFoot, sample.swingFoot]).filter(Number.isFinite));
  ui.sceneBounds = {
    baseline: ui.baseline,
    trial: ui.trial,
    minX: positions.length ? Math.min(...positions) - .25 : -.6,
    maxX: positions.length ? Math.max(...positions) + .25 : .6,
    maxHeight: Math.max(DEFAULT_CONFIG.height, ...runs.map((run) => run.config?.height ?? DEFAULT_CONFIG.height)),
  };
  return ui.sceneBounds;
}
function enableFallback(reason) {
  if (ui.renderer) ui.renderer.dispose();
  ui.renderer = null;
  let canvas = el('robot-canvas');
  let context = canvas.getContext('2d');
  if (!context) {
    const replacement = canvas.cloneNode(false);
    canvas.replaceWith(replacement);
    canvas = replacement;
    context = canvas.getContext('2d');
  }
  ui.context2d = context;
  ui.renderMode = '2d';
  el('scene-fallback-note').hidden = false;
  el('scene-fallback-note').textContent = `${reason} · generated 2D side view from the same sample`;
  el('scene-mode-label').textContent = 'Sagittal dynamics · generated 2D view';
}
function setupRenderer() {
  const canvas = el('robot-canvas');
  ui.scene = new THREE.Scene();
  ui.scene.background = new THREE.Color('#0D0D0F');
  ui.camera = new THREE.OrthographicCamera(-2, 2, 2, -2, .01, 100);
  ui.camera.position.set(0, 1.1, 6); ui.camera.lookAt(0, 1.0, 0);
  ui.scene.add(new THREE.HemisphereLight('#FAFAFA', '#18181B', 1.8));
  const key = new THREE.DirectionalLight('#FFFFFF', 2.6); key.position.set(-3, 5, 5); key.castShadow = true; ui.scene.add(key);
  const fill = new THREE.DirectionalLight('#34D399', .55); fill.position.set(4, 2, -3); ui.scene.add(fill);
  ui.groundUniforms = {
    uTime: { value: 0 },
    uImpulse: { value: 23.2 },
    uCopX: { value: 0 },
    uFrictionMargin: { value: 0.65 },
    uIsCaptured: { value: 0 },
  };
  const groundMat = new THREE.ShaderMaterial({
    uniforms: ui.groundUniforms,
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uImpulse;
      uniform float uCopX;
      uniform float uFrictionMargin;
      uniform float uIsCaptured;
      varying vec3 vWorldPos;
      void main() {
        vec3 base = vec3(0.051, 0.051, 0.059); // #0D0D0F
        float gxMajor = 1.0 - smoothstep(0.0, 0.014, abs(fract(vWorldPos.x * 4.0 + 0.5) - 0.5) * 0.25);
        float gzMajor = 1.0 - smoothstep(0.0, 0.014, abs(fract(vWorldPos.z * 4.0 + 0.5) - 0.5) * 0.25);
        float grid = max(gxMajor, gzMajor) * 0.22;
        vec3 gridCol = vec3(0.24, 0.24, 0.28);

        // Friction margin proximity tint around active CoP
        float distCop = abs(vWorldPos.x - uCopX);
        float prox = exp(-distCop * 2.8);
        float slipStress = clamp(1.0 - uFrictionMargin / 0.35, 0.0, 1.0);
        vec3 statusCol = mix(vec3(0.043, 0.478, 0.325), vec3(0.851, 0.149, 0.149), slipStress);
        if (uIsCaptured > 0.5 && slipStress < 0.35) statusCol = vec3(0.204, 0.827, 0.600);
        gridCol = mix(gridCol, statusCol, prox * (0.35 + 0.65 * slipStress));

        // Impulse shockwave ring expanding from x=0 during t in [0, 0.45]
        float wave = 0.0;
        if (uTime >= 0.0 && uTime <= 0.45 && abs(uImpulse) > 0.1) {
          float radius = uTime * 3.8;
          float d = length(vec2(vWorldPos.x, vWorldPos.z));
          float ring = exp(-pow((d - radius) * 9.0, 2.0));
          float fade = 1.0 - smoothstep(0.12, 0.45, uTime);
          wave = ring * fade * 0.85;
        }

        float edgeFade = exp(-abs(vWorldPos.z) * 0.9) * exp(-abs(vWorldPos.x) * 0.12);
        vec3 col = base + gridCol * grid * edgeFade + vec3(0.851, 0.149, 0.149) * wave * edgeFade;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(30, 3.2), groundMat);
  ground.rotation.x = -Math.PI / 2; ground.position.y = -.004; ui.scene.add(ground);
  const lineMat = new THREE.LineBasicMaterial({ color: '#7f9791', transparent: true, opacity: .82 });
  const groundLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-15, 0, 0), new THREE.Vector3(15, 0, 0)]), lineMat);
  ui.scene.add(groundLine);
  const tickPoints = [];
  for (let x = -2.0; x <= 2.0 + 1e-9; x += 0.25) {
    tickPoints.push(new THREE.Vector3(x, 0.001, -0.18), new THREE.Vector3(x, 0.001, 0.18));
  }
  const tickLines = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(tickPoints), new THREE.LineBasicMaterial({ color: '#4d6464', transparent: true, opacity: .55 }));
  ui.scene.add(tickLines);
  const starCount = 48;
  const starPos = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    starPos[i * 3] = ((i * 37) % 100) / 100 * 5.0 - 2.5;
    starPos[i * 3 + 1] = ((i * 53) % 100) / 100 * 2.1 + 0.15;
    starPos[i * 3 + 2] = ((i * 19) % 100) / 100 * -1.4 - 0.35;
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  ui.telemetryField = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: '#34D399', size: 0.018, transparent: true, opacity: 0.38 }));
  ui.scene.add(ui.telemetryField);
  ui.robotA = createRobot('#243a3d'); ui.scene.add(ui.robotA.root);
  ui.robotB = createRobot('#1d6370', true); ui.scene.add(ui.robotB.root); ui.robotB.root.visible = false;
  if (forced2D) {
    enableFallback('2D view selected');
  } else {
    try {
      const context = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'low-power' });
      if (!context) throw new Error('WebGL2 is unavailable.');
      ui.renderer = new THREE.WebGLRenderer({ canvas, context, antialias: true, alpha: false, powerPreference: 'low-power' });
      ui.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      ui.renderer.setSize(canvas.clientWidth || 640, canvas.clientHeight || 440, false);
      ui.renderer.outputColorSpace = THREE.SRGBColorSpace;
      ui.renderer.shadowMap.enabled = true;
      ui.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      ui.renderMode = 'webgl';
      canvas.addEventListener('webglcontextlost', event => {
        event.preventDefault();
        cancelMotion(); stopPlayback();
        enableFallback('WebGL context lost');
        resizeScene();
      }, { once: true });
    } catch (error) {
      console.warn('WebGL unavailable; using generated canvas scene.', error);
      enableFallback('WebGL unavailable');
    }
  }
  const observer = new ResizeObserver(() => resizeScene());
  observer.observe(el('scene-stage'));
  resizeScene();
}
function resizeScene() {
  const canvas = el('robot-canvas');
  const width = Math.max(1, Math.round(canvas.clientWidth));
  const height = Math.max(1, Math.round(canvas.clientHeight));
  el('comparison-views').hidden = !ui.trial;
  if (ui.renderer) ui.renderer.setSize(width, height, false);
  if (ui.renderMode === '2d') { canvas.width = width * (window.devicePixelRatio || 1); canvas.height = height * (window.devicePixelRatio || 1); }
  scheduleDraw();
}
function fitCamera(viewWidth, viewHeight) {
  const bounds = sceneRunBounds();
  const minX = bounds.minX;
  const maxX = bounds.maxX;
  const minY = -.12;
  const maxY = bounds.maxHeight + 1.04;
  const centerY = (minY + maxY) / 2;
  const aspect = viewWidth / Math.max(viewHeight, 1);
  const halfH = 1.10 * Math.max((maxY - minY) / 2, (maxX - minX) / (2 * aspect));
  const centerX = (minX + maxX) / 2;
  ui.camera.left = -halfH * aspect; ui.camera.right = halfH * aspect;
  ui.camera.top = halfH; ui.camera.bottom = -halfH;
  const blend = THREE.MathUtils.clamp(ui.cameraMix.value, 0, 1);
  const px = effectiveReducedMotion() ? 0 : ui.pointerParallax.x * 0.14;
  const py = effectiveReducedMotion() ? 0 : ui.pointerParallax.y * 0.08;
  const side = new THREE.Vector3(centerX + px, centerY + py, 6);
  const inspect = new THREE.Vector3(centerX + halfH * .86 + px, centerY + halfH * .25 + py, 5.2);
  ui.camera.position.copy(side.lerp(inspect, blend));
  ui.camera.lookAt(centerX, centerY, 0);
  ui.camera.updateProjectionMatrix();
}
function syncGroundShader(run, time) {
  if (!ui.groundUniforms || !run) return;
  const sample = sampleFor(run, time);
  ui.groundUniforms.uTime.value = time;
  ui.groundUniforms.uImpulse.value = run.config?.impulse ?? 0;
  ui.groundUniforms.uCopX.value = Number.isFinite(sample?.cop) ? sample.cop : (sample?.stanceFoot ?? 0);
  ui.groundUniforms.uFrictionMargin.value = Number.isFinite(sample?.frictionMargin) ? sample.frictionMargin : 0.65;
  ui.groundUniforms.uIsCaptured.value = run.certificate ? 1 : 0;
}
function drawScene() {
  if (!ui.baseline || !ui.replay) {
    const canvas = el('robot-canvas');
    if (ui.renderer) { ui.renderer.setScissorTest(false); ui.renderer.setViewport(0, 0, canvas.clientWidth, canvas.clientHeight); ui.renderer.clear(true, true, true); }
    else if (ui.context2d) { ui.context2d.setTransform(window.devicePixelRatio || 1, 0, 0, window.devicePixelRatio || 1, 0, 0); ui.context2d.clearRect(0, 0, canvas.clientWidth, canvas.clientHeight); }
    return;
  }
  const canvas = el('robot-canvas');
  const width = canvas.clientWidth, height = canvas.clientHeight;
  if (!width || !height) return;
  updateRobot(ui.robotA, ui.baseline, ui.replay.currentTime, ui.selectedMechanism);
  updateRobot(ui.robotB, ui.trial, ui.replay.currentTime, ui.selectedMechanism);
  if (ui.renderer) {
    const comparison = Boolean(ui.trial) && window.innerWidth >= 1000;
    ui.renderer.setScissorTest(true);
    if (comparison) {
      const half = Math.floor(width / 2);
      fitCamera(half, height); ui.robotA.root.visible = true; ui.robotB.root.visible = false;
      syncGroundShader(ui.baseline, ui.replay.currentTime);
      ui.renderer.setViewport(0, 0, half, height); ui.renderer.setScissor(0, 0, half, height); ui.renderer.render(ui.scene, ui.camera);
      ui.robotA.root.visible = false; ui.robotB.root.visible = true;
      syncGroundShader(ui.trial, ui.replay.currentTime);
      fitCamera(width - half, height); ui.renderer.setViewport(half, 0, width - half, height); ui.renderer.setScissor(half, 0, width - half, height); ui.renderer.render(ui.scene, ui.camera);
    } else {
      const activeRun = ui.replay.activeView === 'b' && ui.trial ? ui.trial : ui.baseline;
      fitCamera(width, height); ui.robotA.root.visible = ui.replay.activeView !== 'b' || !ui.trial; ui.robotB.root.visible = ui.replay.activeView === 'b' && Boolean(ui.trial);
      syncGroundShader(activeRun, ui.replay.currentTime);
      ui.renderer.setViewport(0, 0, width, height); ui.renderer.setScissor(0, 0, width, height); ui.renderer.render(ui.scene, ui.camera);
    }
    ui.renderer.setScissorTest(false);
    return;
  }
  if (ui.context2d) drawFallback(canvas, width, height);
}
function drawFallback(canvas, cssWidth, cssHeight) {
  const ctx = ui.context2d, ratio = window.devicePixelRatio || 1;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0); ctx.clearRect(0, 0, cssWidth, cssHeight);
  const comparison = Boolean(ui.trial) && window.innerWidth >= 1000;
  const panels = comparison ? [[0, cssWidth / 2, ui.baseline, 'A'], [cssWidth / 2, cssWidth / 2, ui.trial, 'B']] : [[0, cssWidth, ui.replay.activeView === 'b' && ui.trial ? ui.trial : ui.baseline, ui.replay.activeView === 'b' && ui.trial ? 'B' : 'A']];
  for (const [left, panelWidth, run, label] of panels) {
    if (!run) continue;
    const sample = sampleFor(run, ui.replay.currentTime);
    if (!sample) continue;
    const bounds = sceneRunBounds();
    const minX = Math.min(0, bounds.minX), maxX = Math.max(0, bounds.maxX);
    const h = cssHeight, ground = h - 35;
    const scale = Math.min((h - 70) / (run.config.height + .95), (panelWidth - 40) / (maxX - minX + .5));
    const center = left + panelWidth / 2 - (minX + maxX) * scale / 2, rootX = center + sample.x * scale;
    ctx.save(); ctx.beginPath(); ctx.rect(left, 0, panelWidth, h); ctx.clip();
    ctx.fillStyle = '#111c22'; ctx.fillRect(left, 0, panelWidth, h);
    ctx.strokeStyle = 'rgba(126, 213, 208, .10)'; ctx.lineWidth = 1;
    for (let x = left + 18; x < left + panelWidth; x += 28) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
    for (let y = 28; y < ground; y += 28) { ctx.beginPath(); ctx.moveTo(left, y); ctx.lineTo(left + panelWidth, y); ctx.stroke(); }
    ctx.strokeStyle = '#7f9791'; ctx.beginPath(); ctx.moveTo(left + 16, ground); ctx.lineTo(left + panelWidth - 16, ground); ctx.stroke();
    const footX = Number.isFinite(sample.stanceFoot) ? sample.stanceFoot : 0;
    const joint = label === 'B' ? '#456c6d' : '#9da8a3';
    ctx.fillStyle = 'rgba(0, 0, 0, .28)'; ctx.beginPath(); ctx.ellipse(center + footX * scale, ground + 3, Math.max(13, run.config.footHalf * scale * 1.25), 3, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = label === 'B' ? 'rgba(126, 213, 208, .25)' : 'rgba(216, 209, 193, .26)';
    ctx.fillRect(center + (footX - run.config.footHalf) * scale, ground - 3, 2 * run.config.footHalf * scale, 6);
    const comY = ground - run.config.height * scale;
    const stopTime = run.events?.find((event) => event.type === 'model-invalid')?.t ?? ui.replay.currentTime;
    const traceSamples = (run.samples ?? []).filter(row => row.t <= Math.min(ui.replay.currentTime, stopTime) + 1e-12 && Number.isFinite(row.x));
    if (traceSamples.length > 1) {
      ctx.strokeStyle = label === 'B' ? '#7ed5d0' : '#d6c58e'; ctx.globalAlpha = .7; ctx.lineWidth = 1.5; ctx.beginPath();
      traceSamples.forEach((row, index) => { const x = center + row.x * scale; const y = comY; if (index === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); }); ctx.stroke();
      ctx.strokeStyle = '#d7796d'; ctx.setLineDash([3, 3]); ctx.beginPath();
      traceSamples.filter(row => Number.isFinite(row.cop)).forEach((row, index, rows) => { const x = center + row.cop * scale; const y = ground - 2; if (index === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); }); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
    }
    ctx.fillStyle = label === 'B' ? '#7ed5d0' : '#d6c58e'; ctx.beginPath(); ctx.arc(rootX, comY, 4.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#d8d1c1'; ctx.lineWidth = 7; ctx.lineCap = 'round';
    for (const side of [-1, 1]) {
      const targetX = side > 0 ? sample.swingFoot : 0;
      const lift = side > 0 ? (sample.swingHeight || 0) : 0;
      const dx = targetX - sample.x, dy = lift + .07 - run.config.height;
      const distance = Math.hypot(dx, dy);
      const bend = .5 * Math.sqrt(Math.max(0, run.config.legLength ** 2 - distance ** 2));
      const kneeX = dx / 2 - dy * bend / (distance || 1), kneeY = dy / 2 + dx * bend / (distance || 1);
      ctx.strokeStyle = side > 0 ? joint : '#d8d1c1';
      ctx.beginPath(); ctx.moveTo(rootX, comY); ctx.lineTo(rootX + kneeX * scale, comY - kneeY * scale); ctx.lineTo(center + targetX * scale, ground - (lift + .07) * scale); ctx.stroke();
      ctx.fillStyle = '#405255';
      ctx.fillRect(center + (targetX - run.config.footHalf) * scale, ground - (lift + .07) * scale, 2 * run.config.footHalf * scale, .07 * scale);
      ctx.fillStyle = joint; ctx.beginPath(); ctx.arc(rootX + kneeX * scale, comY - kneeY * scale, 3, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = label === 'B' ? '#b7e7df' : '#f1eadb'; ctx.strokeStyle = joint; ctx.lineWidth = 1;
    ctx.fillRect(rootX - 14, comY - 29, 28, 30); ctx.strokeRect(rootX - 14, comY - 29, 28, 30);
    ctx.fillStyle = '#b23b31'; ctx.beginPath(); ctx.arc(center + sample.cop * scale, ground - 2, 3, 0, Math.PI * 2); ctx.fill();
    const impulse = Number(run.config?.impulse);
    const arrow = Math.sign(impulse) * Math.min(34, 10 + Math.abs(impulse) * .55);
    ctx.strokeStyle = '#d7796d'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(rootX - arrow, comY - 48); ctx.lineTo(rootX + arrow, comY - 48); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(rootX + arrow, comY - 48); ctx.lineTo(rootX + arrow - Math.sign(arrow || 1) * 6, comY - 52); ctx.moveTo(rootX + arrow, comY - 48); ctx.lineTo(rootX + arrow - Math.sign(arrow || 1) * 6, comY - 44); ctx.stroke();
    ctx.fillStyle = '#d8e4dc'; ctx.font = '12px Barlow, sans-serif'; ctx.fillText(`${label} · ${sample.phase ?? 'sample'}`, left + 16, 24);
    ctx.fillStyle = '#d7796d'; ctx.font = '10px "IBM Plex Mono", monospace'; ctx.fillText(`${impulse >= 0 ? '+' : ''}${fmt(impulse, 1)} N·s`, left + 16, 40);
    ctx.restore();
  }
  if (comparison) { ctx.strokeStyle = '#c8d2cc'; ctx.beginPath(); ctx.moveTo(cssWidth / 2, 0); ctx.lineTo(cssWidth / 2, cssHeight); ctx.stroke(); }
}
function scheduleDraw() {
  if (document.hidden || ui.raf) return;
  ui.raf = requestAnimationFrame(() => { ui.raf = 0; if (!document.hidden) drawScene(); });
}
function startPlayback() {
  if (!ui.baseline || !ui.replay) return;
  if (ui.replay.currentTime >= Math.max(getRunEndTime(ui.baseline), getRunEndTime(ui.trial))) ui.replay = selectTime(ui.replay, 0);
  ui.playbackResumePending = false;
  ui.replay.playing = true; ui.lastFrame = performance.now();
  el('play').textContent = 'Pause';
  el('play').setAttribute('aria-label', 'Pause playback');
  ui.raf = requestAnimationFrame(playFrame);
}
function stopPlayback(clearLoop = true) {
  if (clearLoop) ui.autoLoop = false;
  if (ui.replay) ui.replay.playing = false;
  ui.playbackResumePending = false;
  if (ui.raf) cancelAnimationFrame(ui.raf);
  ui.raf = 0;
  el('play').textContent = 'Play';
  el('play').setAttribute('aria-label', 'Play playback');
}
function playFrame(now) {
  ui.raf = 0;
  if (!ui.replay?.playing) return;
  if (document.hidden) { ui.playbackResumePending = true; return; }
  const dt = Math.min(.1, Math.max(0, (now - ui.lastFrame) / 1000));
  ui.lastFrame = now;
  const end = Math.max(getRunEndTime(ui.baseline), getRunEndTime(ui.trial));
  const next = Math.min(end, ui.replay.currentTime + dt * ui.playbackRate);
  if (next >= end && ui.autoLoop && !effectiveReducedMotion()) {
    ui.replay = { ...selectTime(ui.replay, 0), playing: true };
    updateTimeControls(); updateEvidence(); highlightSampleRow(); drawScene();
    ui.raf = requestAnimationFrame(playFrame);
    return;
  }
  ui.replay = { ...selectTime(ui.replay, next), playing: next < end };
  updateTimeControls(); updateEvidence(); highlightSampleRow(); drawScene();
  if (next < end) ui.raf = requestAnimationFrame(playFrame);
  else { stopPlayback(); el('scene-status').textContent = `Ended at shared time ${fmt(end, 3)} s`; }
}

function setMechanism(name, animateShell = true) {
  ui.selectedMechanism = name;
  for (const button of $$('.mechanism-row')) {
    const selected = button.dataset.mechanism === name;
    button.classList.toggle('is-selected', selected); button.setAttribute('aria-pressed', String(selected));
  }
  for (const row of $$('.ledger-row')) row.classList.toggle('is-selected', row.dataset.lens === name);
  el('selection-note').textContent = `${name[0].toUpperCase()}${name.slice(1)} selected · presentation inspection only; physical sample is unchanged.`;
  if (animateShell && !effectiveReducedMotion()) {
    cancelMotion();
    const shell = ui.robotA?.shell;
    if (shell) ui.motion = ui.motionController.play('mechanism', shell.position, { x: name === 'torque' ? .025 : 0, duration: name === 'torque' ? 360 : 240, ease: 'outCubic', onUpdate: scheduleDraw });
  } else scheduleDraw();
}
function setCamera(mode) {
  const buttonSide = el('view-side'), buttonInspect = el('view-inspect');
  buttonSide.setAttribute('aria-pressed', String(mode === 'side')); buttonInspect.setAttribute('aria-pressed', String(mode === 'inspect'));
  buttonSide.classList.toggle('is-selected', mode === 'side'); buttonInspect.classList.toggle('is-selected', mode === 'inspect');
  el('scene-mode-label').textContent = mode === 'side' ? (ui.renderMode === '2d' ? 'Sagittal dynamics · generated 2D view' : 'Sagittal dynamics · 3D explanatory view') : 'Inspect · explanatory 3D view';
  if (!ui.camera || ui.renderMode === '2d') return;
  cancelMotion();
  const target = mode === 'side' ? 0 : 1;
  if (effectiveReducedMotion()) { ui.cameraMix.value = target; scheduleDraw(); return; }
  ui.motion = ui.motionController.play('camera', ui.cameraMix, { value: target, duration: 400, ease: 'outCubic', onUpdate: scheduleDraw });
}

function exportRun(format) {
  const run = ui.trial && ui.replay.activeView === 'b' ? ui.trial : ui.baseline;
  el('export-menu-panel').hidden = true;
  el('export-menu-button').setAttribute('aria-expanded', 'false');
  if (!run) { setAnnouncement('No actual run is available to export.'); return; }
  const content = format === 'csv' ? runToCsv(run) : runToJson(run);
  if (!content) { setAnnouncement('This run has no sample rows for CSV export.'); return; }
  downloadText(downloadName(run, format), content, format === 'csv' ? 'text/csv;charset=utf-8' : 'application/json;charset=utf-8');
  setAnnouncement(`${format.toUpperCase()} export started for actual run ${run.id ?? ''}.`);
}

function bindEvents() {
  document.addEventListener('pointerdown', (event) => {
    const target = event.target.closest('button, .mechanism-row');
    if (target) tactile(target);
  });
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    const target = event.target.closest('button, .mechanism-row');
    if (target) tactile(target);
  });
  el('case-select').addEventListener('change', (event) => { stopPlayback(); loadCase(event.target.value); });
  el('divergence-cue')?.addEventListener('click', () => { if (typeof jumpToDivergence === 'function') jumpToDivergence(); });
  el('heatmap-boundary-toggle')?.addEventListener('change', () => { if (typeof renderHeatmap === 'function') renderHeatmap(); });
  const stage = el('scene-stage');
  if (stage) {
    stage.addEventListener('pointermove', (event) => {
      if (effectiveReducedMotion()) return;
      const rect = stage.getBoundingClientRect();
      ui.pointerParallax.x = ((event.clientX - rect.left) / Math.max(1, rect.width) - 0.5) * 2;
      ui.pointerParallax.y = -((event.clientY - rect.top) / Math.max(1, rect.height) - 0.5) * 2;
      scheduleDraw();
    });
    stage.addEventListener('pointerleave', () => {
      ui.pointerParallax.x = 0;
      ui.pointerParallax.y = 0;
      scheduleDraw();
    });
  }
  el('play').addEventListener('click', () => ui.replay?.playing ? stopPlayback() : startPlayback());
  el('restart').addEventListener('click', () => setTime(0));
  el('step-forward').addEventListener('click', () => { cancelMotion(); if (ui.replay) { stopPlayback(); ui.replay = stepTime(ui.replay, 1); updateAll(); } });
  el('step-back').addEventListener('click', () => { cancelMotion(); if (ui.replay) { stopPlayback(); ui.replay = stepTime(ui.replay, -1); updateAll(); } });
  el('previous-event').addEventListener('click', () => moveEvent(-1));
  el('next-event').addEventListener('click', () => moveEvent(1));
  el('time').addEventListener('input', (event) => setTime(event.target.value));
  el('time-input').addEventListener('change', (event) => setTime(event.target.value));
  el('time-input').addEventListener('keydown', (event) => { if (event.key === 'Enter') { setTime(event.target.value); event.currentTarget.blur(); } });
  el('export-json').addEventListener('click', () => exportRun('json'));
  el('export-csv').addEventListener('click', () => exportRun('csv'));
  el('export-menu-button').addEventListener('click', () => {
    const menu = el('export-menu-panel'), open = menu.hidden;
    menu.hidden = !open; el('export-menu-button').setAttribute('aria-expanded', String(open));
    if (open) $('#export-json').focus();
  });
  document.addEventListener('click', (event) => {
    if (!event.target.closest('.export-menu')) { el('export-menu-panel').hidden = true; el('export-menu-button').setAttribute('aria-expanded', 'false'); }
  });
  el('model-details').addEventListener('click', () => toggleModelDrawer(true));
  el('model-close').addEventListener('click', () => toggleModelDrawer(false));
  el('intervention-toggle').addEventListener('click', () => openLeaf(el('intervention-toggle').getAttribute('aria-expanded') !== 'true'));
  el('run-trial').addEventListener('click', runTrial);
  el('discard-draft').addEventListener('click', discardChanges);
  el('leaf-discard').addEventListener('click', discardChanges);
  el('repair-gear').addEventListener('click', () => runRepair('gear'));
  el('repair-latency').addEventListener('click', () => runRepair('latency'));
  el('view-side').addEventListener('click', () => setCamera('side'));
  el('view-inspect').addEventListener('click', () => setCamera('inspect'));
  for (const button of $$('.mechanism-row')) button.addEventListener('click', () => setMechanism(button.dataset.mechanism));
  for (const row of $$('.ledger-row')) {
    row.tabIndex = 0; row.setAttribute('role', 'button');
    row.addEventListener('click', () => setMechanism(row.dataset.lens));
    row.addEventListener('keydown', (event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setMechanism(row.dataset.lens); } });
  }
  for (const field of PARAMETERS) wireParam(field);
  for (const radio of $$('input[name="speed"]')) radio.addEventListener('change', () => { if (radio.checked) ui.playbackRate = Number(radio.value); });
  el('reduce-motion').checked = ui.userReduced;
  el('reduce-motion').addEventListener('change', (event) => { ui.userReduced = event.target.checked; if (effectiveReducedMotion()) cancelMotion(); });
  window.matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', (event) => { ui.reduced = event.matches; if (effectiveReducedMotion()) cancelMotion(); });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      ui.lastFrame = performance.now();
      ui.playbackResumePending = Boolean(ui.replay?.playing);
      if (ui.raf) cancelAnimationFrame(ui.raf);
      ui.raf = 0;
      cancelMotion({ draw: false });
      engine.pause();
    } else if (ui.playbackResumePending && ui.replay?.playing && !ui.raf) {
      ui.playbackResumePending = false;
      ui.lastFrame = performance.now();
      ui.raf = requestAnimationFrame(playFrame);
    } else {
      scheduleDraw();
    }
  });
  document.addEventListener('keydown', (event) => {
    const drawer = el('model-drawer');
    if (drawer.hidden) return;
    if (event.key === 'Escape') { event.preventDefault(); toggleModelDrawer(false); }
    if (event.key === 'Tab') {
      const controls = [...drawer.querySelectorAll('button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex="0"]')]
        .filter(node => node.getClientRects().length && !node.closest('[hidden]'));
      const first = controls[0] ?? drawer, last = controls.at(-1) ?? drawer;
      if (event.shiftKey && (document.activeElement === first || !drawer.contains(document.activeElement))) {
        event.preventDefault(); last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || !drawer.contains(document.activeElement))) {
        event.preventDefault(); first.focus();
      }
    }
  });
  const sampleBody = el('sample-table').querySelector('tbody');
  sampleBody.addEventListener('click', (event) => {
    const row = event.target.closest('tbody tr'); if (!row || !ui.baseline) return;
    const index = [...row.parentElement.children].indexOf(row); focusSampleRow(index, { seek: true });
  });
  sampleBody.addEventListener('keydown', (event) => {
    const row = event.target.closest('tbody tr');
    if (!row || !ui.baseline) return;
    const index = [...row.parentElement.children].indexOf(row);
    if (event.key === 'ArrowDown') { event.preventDefault(); focusSampleRow(index + 1); return; }
    if (event.key === 'ArrowUp') { event.preventDefault(); focusSampleRow(index - 1); return; }
    if (event.key === 'Home') { event.preventDefault(); focusSampleRow(0); return; }
    if (event.key === 'End') { event.preventDefault(); focusSampleRow(ui.baseline.samples.length - 1); return; }
    if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); focusSampleRow(index, { seek: true }); }
  });
  for (const radio of $$('input[name="active-view"]')) radio.addEventListener('change', () => {
    if (!radio.checked || !ui.replay) return;
    ui.replay.activeView = radio.value;
    updateExportLabels();
    el('scene-chrome-top').classList.toggle('is-hidden-mobile', radio.value === 'b');
    el('trial-scene-tag').classList.toggle('is-selected-mobile', radio.value === 'b');
    scheduleDraw();
  });
}

function diagnostics() {
  return Object.freeze({
    getState() {
      return {
        baseline: structuredClone(ui.baseline),
        trial: structuredClone(ui.trial),
        repair: structuredClone(ui.repair),
        time: ui.replay?.currentTime ?? 0,
        playing: Boolean(ui.replay?.playing),
        dirty: Boolean(ui.replay?.dirty),
        renderMode: ui.renderMode,
        activePresentationMotion: ui.motionController.activeCount,
      };
    },
  });
}
Object.defineProperty(window, '__fallline', { value: diagnostics(), writable: false, configurable: false, enumerable: false });

function jumpToDivergence() {
  if (!ui.replay || !ui.baseline) return;
  stopPlayback();
  cancelMotion();
  const reaction = (ui.baseline.events ?? []).find((event) => event.type === 'reaction');
  const targetTime = reaction ? reaction.t : (ui.baseline.config?.latency ?? 0.07);
  ui.replay = reaction ? seekEvent(ui.replay, reaction.id) : selectTime(ui.replay, targetTime);
  ui.selectedEventOverride = null;
  updateAll();
  setAnnouncement(`Jumped to divergence at ${fmt(targetTime, 3)} s: reaction delay ends; 12:1 stalls at 21.97 N·s capacity while 15:1 commits a 0.33 s step.`);
}

function updateHeatmapInspector(cell) {
  const box = el('heatmap-inspector');
  if (!box || !cell) return;
  const delayMs = Math.round(cell.latency * 1000);
  const outcome = cell.base.certificate ? 'Certified recovery' : `No certificate (${cell.base.status})`;
  const cap = Number.isFinite(cell.base.plan?.capacity) ? `${fmt(cell.base.plan.capacity, 2)} N·s` : 'Unavailable';
  const constraint = cell.base.limitingConstraint && cell.base.limitingConstraint !== 'none'
    ? `Limiting constraint: ${cell.base.limitingConstraint}`
    : `Capture margin: +${fmt(cell.base.summary?.captureMargin, 4)} m`;
  const fineText = cell.fine
    ? ` · Fine-grid check (0.0025 s, 451 samples): ${cell.fine.certificate ? 'certified' : cell.fine.status}${cell.outcomeChanged ? ' (OUTCOME FLIPPED)' : ' (outcome unchanged)'}`
    : '';
  const tag = cell.isBaseline ? ' [Baseline A]' : cell.isRepair ? ' [Repair B]' : '';
  box.textContent = `${cell.gearRatio}:1 · ${delayMs} ms${tag} — ${outcome} · Plan capacity ${cap} · ${constraint}${fineText}`;
}

async function selectHeatmapCell(cell) {
  if (!cell) return;
  ui.selectedHeatmapKey = `${cell.gearRatio}:${cell.latency}`;
  renderHeatmap();
  updateHeatmapInspector(cell);
  const config = { ...DEFAULT_CONFIG, gearRatio: cell.gearRatio, latency: cell.latency };
  setStatus(`Loading ${cell.gearRatio}:1 · ${Math.round(cell.latency * 1000)} ms run…`, 'busy');
  const run = await request('solve', config, {}, 'Solving heatmap cell…');
  if (!run) return;
  if (!ui.baseline) ui.baseline = run;
  ui.trial = run;
  ui.repair = {
    kind: 'heatmap',
    found: Boolean(run.certificate),
    config: run.config,
    run,
    changed: changedFields(ui.baseline.config, run.config),
  };
  ui.replay = createReplayState({ baseline: ui.baseline, trial: run, renderMode: ui.renderMode });
  el('trial-scene-tag').hidden = false;
  el('timeline-b-row').hidden = false;
  el('scene-stage').dataset.mode = 'comparison';
  updateAll();
  revealComparison();
  setAnnouncement(`Loaded ${cell.gearRatio}:1 at ${Math.round(cell.latency * 1000)} ms in Plate B. ${runLabel(run)}.`);
}

function renderHeatmap() {
  const grid = el('heatmap-grid');
  if (!grid || !challengeHeatmap?.cells) return;
  const showBoundary = el('heatmap-boundary-toggle')?.checked ?? true;
  const gears = challengeHeatmap.gearRatios.slice().sort((a, b) => b - a);
  const delays = challengeHeatmap.latencies;
  grid.style.gridTemplateColumns = `72px repeat(${delays.length}, minmax(48px, 1fr))`;
  grid.innerHTML = '';

  const corner = document.createElement('div');
  corner.className = 'hm-corner';
  corner.textContent = 'gear \\ ms';
  grid.appendChild(corner);

  for (let cIdx = 0; cIdx < delays.length; cIdx++) {
    const l = delays[cIdx];
    const col = document.createElement('div');
    col.className = 'hm-col-head';
    col.dataset.col = String(cIdx);
    col.setAttribute('role', 'columnheader');
    col.textContent = `${Math.round(l * 1000)} ms`;
    grid.appendChild(col);
  }

  const byKey = new Map(challengeHeatmap.cells.map((c) => [`${c.gearRatio}:${c.latency}`, c]));
  let selectedCell = null;

  const setCrosshair = (row, col) => {
    for (const node of grid.querySelectorAll('.is-crosshair, .is-ripple-1, .is-ripple-2')) {
      node.classList.remove('is-crosshair', 'is-ripple-1', 'is-ripple-2');
    }
    if (row === null || col === null) return;
    for (const node of grid.querySelectorAll(`[data-row="${row}"], [data-col="${col}"]`)) node.classList.add('is-crosshair');
    if (effectiveReducedMotion()) return;
    for (const cellNode of grid.querySelectorAll('.hm-cell')) {
      const dr = Math.abs(Number(cellNode.dataset.row) - row);
      const dc = Math.abs(Number(cellNode.dataset.col) - col);
      const dist = dr + dc;
      if (dist === 1) cellNode.classList.add('is-ripple-1');
      else if (dist === 2) cellNode.classList.add('is-ripple-2');
    }
  };

  gears.forEach((g, rIdx) => {
    const rowHead = document.createElement('div');
    rowHead.className = 'hm-row-head';
    rowHead.dataset.row = String(rIdx);
    rowHead.setAttribute('role', 'rowheader');
    rowHead.textContent = `${g}:1`;
    grid.appendChild(rowHead);

    delays.forEach((l, cIdx) => {
      const cell = byKey.get(`${g}:${l}`);
      const key = `${g}:${l}`;
      const isSelected = ui.selectedHeatmapKey === key;
      if (isSelected) selectedCell = cell;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `hm-cell ${cell.base.certificate ? 'is-ok' : 'is-fail'}${showBoundary && cell.boundary ? ' is-boundary-marked' : ''}${isSelected ? ' is-selected' : ''}`;
      btn.setAttribute('role', 'gridcell');
      btn.dataset.row = String(rIdx);
      btn.dataset.col = String(cIdx);
      const delayMs = Math.round(l * 1000);
      const roleNote = cell.isBaseline ? ', baseline 12:1' : cell.isRepair ? ', repair 15:1' : '';
      const boundaryNote = cell.boundary ? ', boundary rechecked' : '';
      btn.setAttribute('aria-label', `Gear ${g}:1, delay ${delayMs} ms: ${cell.base.certificate ? 'certified' : 'no certificate'}, capacity ${fmt(cell.base.plan?.capacity, 1)} N·s${roleNote}${boundaryNote}`);
      if (cell.isBaseline || cell.isRepair) {
        const tag = document.createElement('span');
        tag.className = `hm-cell-tag ${cell.isBaseline ? 'hm-cell-tag-a' : 'hm-cell-tag-b'}`;
        tag.textContent = cell.isBaseline ? 'A' : 'B';
        btn.appendChild(tag);
      }
      const main = document.createElement('span');
      main.textContent = cell.base.certificate ? 'OK' : 'NO';
      const sub = document.createElement('span');
      sub.className = 'hm-cell-sub';
      sub.textContent = Number.isFinite(cell.base.plan?.capacity) ? `${fmt(cell.base.plan.capacity, 1)}` : '—';
      btn.append(main, sub);

      btn.addEventListener('pointerenter', () => setCrosshair(rIdx, cIdx));
      btn.addEventListener('pointerleave', () => setCrosshair(null, null));
      btn.addEventListener('focus', () => setCrosshair(rIdx, cIdx));
      btn.addEventListener('blur', () => setCrosshair(null, null));
      btn.addEventListener('click', () => selectHeatmapCell(cell));
      btn.addEventListener('keydown', (event) => {
        let nr = rIdx, nc = cIdx;
        if (event.key === 'ArrowRight') nc = Math.min(delays.length - 1, cIdx + 1);
        else if (event.key === 'ArrowLeft') nc = Math.max(0, cIdx - 1);
        else if (event.key === 'ArrowDown') nr = Math.min(gears.length - 1, rIdx + 1);
        else if (event.key === 'ArrowUp') nr = Math.max(0, rIdx - 1);
        else return;
        event.preventDefault();
        grid.querySelector(`.hm-cell[data-row="${nr}"][data-col="${nc}"]`)?.focus();
      });
      grid.appendChild(btn);
    });
  });

  if (selectedCell) updateHeatmapInspector(selectedCell);
}

setupRenderer();
bindEvents();
renderHeatmap();
for (const param of PARAMETERS) {
  if (param.key === 'impulse') {
    const selected = new URLSearchParams(location.search).get('case');
    if (selected && selected in CASES) { el('case-select').value = selected; ui.caseId = selected; }
  }
}
loadCase(ui.caseId);
