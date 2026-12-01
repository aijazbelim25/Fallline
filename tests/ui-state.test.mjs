import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createReplayState,
  selectTime,
  stepTime,
  seekEvent,
  nextEvent,
  previousEvent,
  createRequestGate,
  markDraft,
  discardDraft,
  changedFields,
  getRunEndTime,
  sampleIndexAt,
} from '../src/ui/state.mjs';

const run = {
  id: 'run-a',
  config: { gearRatio: 12, latency: 0.07, impulse: 23.2 },
  status: 'no-certificate',
  terminalTime: 0.9,
  samples: [
    { t: 0, x: 0, v: 0, phase: 'latency' },
    { t: 0.25, x: 0.02, v: 0.1, phase: 'swing' },
    { t: 0.5, x: 0.03, v: 0, phase: 'capture' },
    { t: 0.9, x: 0.03, v: 0, phase: 'capture' },
  ],
  events: [
    { id: 'impulse', t: 0, type: 'impulse', label: 'Impulse' },
    { id: 'moment', t: 0.25, type: 'limit', label: 'Moment limit' },
    { id: 'end', t: 0.9, type: 'no-certificate', label: 'No certificate' },
  ],
};

test('replay state starts at the first reported limit and is paused', () => {
  const state = createReplayState({ baseline: run });
  assert.equal(state.currentTime, 0.25);
  assert.equal(state.playing, false);
  assert.equal(state.selectedEventId, 'moment');
  assert.equal(state.activeView, 'a');
});

test('selectTime clamps to the run terminal and keeps exact requested sample identity', () => {
  const state = createReplayState({ baseline: run });
  const selected = selectTime(state, 2);
  assert.equal(selected.currentTime, 0.9);
  assert.equal(selected.selectedSampleIndex, 3);
  assert.equal(selected.playing, false);
  assert.equal(selectTime(state, -1).currentTime, 0);
});

test('stepTime advances by sample identity and never extrapolates', () => {
  const state = createReplayState({ baseline: run });
  const next = stepTime(state, 1);
  assert.equal(next.currentTime, 0.5);
  assert.equal(next.selectedSampleIndex, 2);
  const last = stepTime(next, 99);
  assert.equal(last.currentTime, 0.9);
  assert.equal(last.playing, false);
});

test('event seeking uses the shared clock and event order', () => {
  const state = createReplayState({ baseline: run });
  assert.equal(nextEvent(state).currentTime, 0.9);
  assert.equal(previousEvent(selectTime(state, 0.9)).currentTime, 0.25);
  assert.equal(seekEvent(state, 'impulse').currentTime, 0);
});

test('request gate rejects late results after a newer request', () => {
  const gate = createRequestGate();
  const first = gate.begin('baseline');
  const second = gate.begin('trial');
  assert.equal(gate.accepts(first), false);
  assert.equal(gate.accepts(second), true);
  assert.equal(gate.accepts({ generation: second.generation, identity: 'other' }), false);
});

test('draft changes are explicit, reversible, and never mutate the result config', () => {
  const state = createReplayState({ baseline: run });
  const drafted = markDraft(state, { ...run.config, gearRatio: 18 });
  assert.equal(drafted.dirty, true);
  assert.deepEqual(changedFields(run.config, drafted.draftConfig), [
    { field: 'gearRatio', before: 12, after: 18 },
  ]);
  assert.equal(run.config.gearRatio, 12);
  assert.equal(discardDraft(drafted).dirty, false);
  assert.deepEqual(discardDraft(drafted).draftConfig, run.config);
});

test('sampleIndexAt follows last-sample-at-or-before shared replay time', () => {
  assert.equal(sampleIndexAt(run, 0), 0);
  assert.equal(sampleIndexAt(run, 0.249), 0);
  assert.equal(sampleIndexAt(run, 0.25), 1);
  assert.equal(sampleIndexAt(run, 99), 3);
  assert.equal(sampleIndexAt({ samples: [] }, 0), -1);
});

test('run end prefers the terminal label but falls back to the last sample', () => {
  assert.equal(getRunEndTime(run), 0.9);
  assert.equal(getRunEndTime({ samples: [{ t: 0.4 }] }), 0.4);
  assert.equal(getRunEndTime(null), 0);
});
