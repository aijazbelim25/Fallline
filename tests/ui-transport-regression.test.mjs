import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import * as state from '../src/ui/state.mjs';

const sourceLines = readFileSync(new URL('../src/ui/app.mjs', import.meta.url), 'utf8').split(/\r?\n/);

// Execute the app's actual transport functions and event bindings without booting
// WebGL/a worker. Only DOM surfaces, presentation rendering, and the RAF clock
// are fixtures; replay selection comes from the real state module.
function appFunction(name) {
  const start = sourceLines.findIndex(line => line.startsWith(`function ${name}(`));
  assert.notEqual(start, -1, `Missing app function: ${name}`);
  const end = sourceLines[start].endsWith('}') ? start
    : sourceLines.findIndex((line, index) => index > start && line === '}');
  assert.ok(end >= start, `Missing app function end: ${name}`);
  return sourceLines.slice(start, end + 1).join('\n');
}

function freezeDeep(value) {
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) freezeDeep(child);
    Object.freeze(value);
  }
  return value;
}

function eventTarget() {
  const listeners = new Map();
  const attributes = new Map();
  return {
    textContent: '',
    style: { setProperty() {} },
    addEventListener(type, listener) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(listener);
    },
    dispatch(type, event = {}) {
      for (const listener of listeners.get(type) ?? []) listener(event);
    },
    setAttribute(name, value) { attributes.set(name, value); },
    getAttribute(name) { return attributes.get(name); },
    querySelector() { return eventTarget(); },
  };
}

function harness() {
  const baseline = freezeDeep({
    id: 'recorded-a', config: { impulse: 23.2, latency: 0.07 }, terminalTime: 1,
    samples: [0, 0.25, 0.5, 0.75, 1].map(t => ({ t, x: t / 10 })),
    events: [
      { id: 'impulse', type: 'impulse', label: 'Impulse', t: 0 },
      { id: 'touchdown', type: 'touchdown', label: 'Touchdown', t: 0.5 },
      { id: 'end', type: 'end', label: 'End', t: 1 },
    ],
  });
  const trial = freezeDeep({
    id: 'recorded-b', config: { impulse: 23.2, latency: 0.04 }, terminalTime: 1.5,
    samples: [0, 0.5, 1, 1.5].map(t => ({ t, x: -t / 10 })),
    events: [{ id: 'trial-touchdown', type: 'touchdown', label: 'Trial touchdown', t: 0.75 }],
  });
  const recorded = JSON.stringify([baseline, trial]);
  const elements = new Map();
  const el = id => {
    if (!elements.has(id)) elements.set(id, eventTarget());
    return elements.get(id);
  };
  const frames = new Map();
  const cancelled = [];
  const traceTimes = [];
  let frameId = 0;
  let now = 1000;
  let draws = 0;
  let traceFinishes = 0;
  const document = Object.assign(eventTarget(), { hidden: false });
  const media = eventTarget();
  const ui = {
    baseline, trial, replay: state.createReplayState({ baseline, trial }),
    selectedEventOverride: null, playbackRate: 1, lastFrame: 0,
    playbackResumePending: false, raf: 0, reduced: false, userReduced: false,
    motion: null, motionController: { completeAll() {} },
    traceController: { setTime(time) { traceTimes.push(time); }, finishPresentation() { traceFinishes += 1; } },
  };
  const noop = () => {};
  const context = {
    ...state, ui, el, document, PARAMETERS: [], $$: () => [],
    window: { matchMedia: () => media }, engine: { pause: noop },
    performance: { now: () => now },
    requestAnimationFrame(callback) { frames.set(++frameId, callback); return frameId; },
    cancelAnimationFrame(id) { cancelled.push(id); frames.delete(id); },
    fmt: value => String(value), setAnnouncement: noop,
    updateHeader: noop, updateOutcome: noop, renderTimeline: noop,
    updateEventList: noop, updateEvidence: noop, updateSampleTable: noop,
    updateProvenance: noop, updateDrawer: noop, highlightSampleRow: noop,
    drawScene() { draws += 1; },
    runTrial: noop, discardChanges: noop,
  };
  const functions = [
    'effectiveReducedMotion', 'selectedEvent', 'setTime', 'updateTimeControls',
    'setEvent', 'moveEvent', 'updateAll', 'cancelMotion', 'scheduleDraw',
    'startPlayback', 'stopPlayback', 'playFrame', 'bindEvents',
  ];
  runInNewContext(`${functions.map(appFunction).join('\n')}\nbindEvents();`, context,
    { filename: 'app-transport-source-bound.mjs' });
  return {
    ui, el, document, media, frames, cancelled, traceTimes, context,
    get draws() { return draws; },
    get traceFinishes() { return traceFinishes; },
    click(id) { el(id).dispatch('click'); },
    transport() {
      return { playing: ui.replay.playing, label: el('play').textContent, aria: el('play').getAttribute('aria-label') };
    },
    advance(milliseconds = 16) {
      now += milliseconds;
      const pending = [...frames.entries()];
      for (const [id, callback] of pending) {
        if (!frames.delete(id)) continue;
        callback(now);
      }
    },
    assertRecordedUnchanged() {
      assert.equal(ui.replay.baseline, baseline);
      assert.equal(ui.replay.trial, trial);
      assert.equal(JSON.stringify([baseline, trial]), recorded);
    },
  };
}

const paused = { playing: false, label: 'Play', aria: 'Play playback' };
const playing = { playing: true, label: 'Pause', aria: 'Pause playback' };

function assertStoppedAt(app, time, playbackFrame) {
  assert.equal(app.ui.replay.currentTime, time);
  assert.deepEqual(app.transport(), paused);
  assert.equal(app.ui.playbackResumePending, false);
  assert.ok(app.cancelled.includes(playbackFrame), 'Explicit seek cancels the playback RAF');
  assert.equal(app.traceTimes.at(-1), time, 'The trace receives the shared seek time');
  assert.equal(app.frames.size, app.document.hidden ? 0 : 1, 'Only the requested static redraw may remain');
  app.advance();
  assert.equal(app.ui.replay.currentTime, time, 'No playback advance after the explicit seek');
  assert.equal(app.frames.size, 0, 'No continuing replay RAF after the redraw');
  app.assertRecordedUnchanged();
}

test('selecting a recorded event during playback restores the Play transport', () => {
  const app = harness();
  app.click('play');
  assert.deepEqual(app.transport(), playing);
  const playbackFrame = app.ui.raf;
  const event = app.ui.baseline.events[1];
  app.context.setEvent(event);
  assertStoppedAt(app, event.t, playbackFrame);
  assert.equal(app.ui.selectedEventOverride, event);
});

for (const [control, expectedTime] of [['step-forward', 0.75], ['step-back', 0.25]]) {
  test(`${control} during playback restores the Play transport at the recorded sample`, () => {
    const app = harness();
    app.context.setTime(0.5);
    app.advance();
    app.click('play');
    assert.deepEqual(app.transport(), playing);
    const playbackFrame = app.ui.raf;
    app.click(control);
    assertStoppedAt(app, expectedTime, playbackFrame);
    assert.equal(app.ui.replay.selectedSampleIndex, expectedTime === 0.75 ? 3 : 1);
    app.click('play');
    assert.deepEqual(app.transport(), playing);
    app.advance();
    assert.ok(app.ui.replay.currentTime > expectedTime, 'Play resumes after stepping');
    assert.equal(app.frames.size, 1, 'Playback keeps one queued RAF');
    app.click('play');
    assert.deepEqual(app.transport(), paused);
    assert.equal(app.frames.size, 0, 'Pause cancels playback');
    app.assertRecordedUnchanged();
  });
}

for (const [control, expectedTime] of [['previous-event', 0], ['next-event', 0.5]]) {
  test(`${control} stops playback at the adjacent recorded event`, () => {
    const app = harness();
    app.context.setTime(0.25);
    app.advance();
    app.click('play');
    const playbackFrame = app.ui.raf;
    app.click(control);
    assertStoppedAt(app, expectedTime, playbackFrame);
    assert.equal(app.ui.replay.selectedEventId, expectedTime === 0 ? 'impulse' : 'touchdown');
  });
}

test('a trial event stops both views on the shared clock without replacing recorded runs', () => {
  const app = harness();
  app.click('play');
  const playbackFrame = app.ui.raf;
  const event = app.ui.trial.events[0];
  app.context.setEvent(event);
  assertStoppedAt(app, event.t, playbackFrame);
  assert.equal(app.ui.selectedEventOverride, event);
});

test('chart/time seeking still cancels playback and synchronizes the transport', () => {
  const app = harness();
  app.click('play');
  const playbackFrame = app.ui.raf;
  app.context.setTime(0.25);
  assertStoppedAt(app, 0.25, playbackFrame);
  assert.equal(app.ui.selectedEventOverride, null);
});

test('Play/Pause and natural completion retain the single-RAF shared playback clock', () => {
  const app = harness();
  app.click('play');
  assert.deepEqual(app.transport(), playing);
  for (let frame = 0; frame < 3; frame += 1) {
    assert.equal(app.frames.size, 1);
    app.advance();
  }
  const pausedTime = app.ui.replay.currentTime;
  assert.ok(pausedTime > 0);
  assert.equal(app.draws, 3, 'Each playback frame draws directly once');
  app.click('play');
  assert.deepEqual(app.transport(), paused);
  assert.equal(app.frames.size, 0);
  app.advance();
  assert.equal(app.ui.replay.currentTime, pausedTime);
  app.click('play');
  for (let frame = 0; frame < 20 && app.ui.replay.playing; frame += 1) {
    assert.equal(app.frames.size, 1);
    app.advance(100);
  }
  assert.deepEqual(app.transport(), paused);
  assert.equal(app.ui.replay.currentTime, app.ui.trial.terminalTime);
  assert.equal(app.traceTimes.at(-1), app.ui.trial.terminalTime);
  assert.equal(app.frames.size, 0);
  app.assertRecordedUnchanged();
});

test('an explicit event seek while hidden clears pending replay resumption', () => {
  const app = harness();
  app.click('play');
  const playbackFrame = app.ui.raf;
  app.document.hidden = true;
  app.document.dispatch('visibilitychange');
  assert.equal(app.ui.playbackResumePending, true);
  assert.equal(app.frames.size, 0);
  app.context.setEvent(app.ui.baseline.events[1]);
  assertStoppedAt(app, 0.5, playbackFrame);
  app.document.hidden = false;
  app.document.dispatch('visibilitychange');
  app.advance();
  assert.deepEqual(app.transport(), paused);
  assert.equal(app.ui.replay.currentTime, 0.5);
  assert.equal(app.frames.size, 0);
});

test('visibility resumption still schedules one playback RAF', () => {
  const app = harness();
  app.click('play');
  app.advance();
  const hiddenTime = app.ui.replay.currentTime;
  app.document.hidden = true;
  app.document.dispatch('visibilitychange');
  app.advance(5000);
  assert.equal(app.ui.replay.currentTime, hiddenTime);
  assert.equal(app.frames.size, 0);
  app.document.hidden = false;
  app.document.dispatch('visibilitychange');
  assert.equal(app.frames.size, 1);
  app.advance(16);
  assert.deepEqual(app.transport(), playing);
  assert.ok(app.ui.replay.currentTime > hiddenTime);
  assert.ok(app.ui.replay.currentTime - hiddenTime < 0.1, 'No hidden-time catch-up');
  assert.equal(app.frames.size, 1);
  app.click('play');
  assert.deepEqual(app.transport(), paused);
  app.assertRecordedUnchanged();
});

for (const preference of ['manual', 'OS']) {
  test(`${preference} reduced motion does not desynchronize an explicit sample step`, () => {
    const app = harness();
    app.click('play');
    const playbackFrame = app.ui.raf;
    if (preference === 'manual') app.el('reduce-motion').dispatch('change', { target: { checked: true } });
    else app.media.dispatch('change', { matches: true });
    assert.deepEqual(app.transport(), playing, 'Reducing presentation motion does not stop physical replay');
    assert.equal(app.frames.size, 1);
    app.click('step-forward');
    assertStoppedAt(app, 0.25, playbackFrame);
  });
}

for (const reason of ['manual reduction', 'OS reduction', 'hidden document']) {
  test(`${reason} finishes the recorded trace reveal without changing replay data`, () => {
    const app = harness();
    const time = app.ui.replay.currentTime;
    if (reason === 'manual reduction') app.el('reduce-motion').dispatch('change', { target: { checked: true } });
    else if (reason === 'OS reduction') app.media.dispatch('change', { matches: true });
    else { app.document.hidden = true; app.document.dispatch('visibilitychange'); }
    assert.equal(app.traceFinishes, 1);
    assert.equal(app.ui.replay.currentTime, time);
    app.assertRecordedUnchanged();
  });
}
