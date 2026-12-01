import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTraceGeometry, createRecoveryTrace, nearestSample } from '../src/ui/recovery-trace.mjs';

const run = (samples, extra = {}) => ({ samples, ...extra });

const baseline = run([
  { t: 0, x: 0 },
  { t: 0.5, x: -0.24 },
  { t: 1, x: 0.18 },
], { terminalTime: 1, events: [{ id: 'impulse', t: 0, label: 'Impulse applied' }] });

const trial = run([
  { t: 0, x: 0 },
  { t: 0.4, x: 0.12 },
  { t: 0.8, x: 0.04 },
], { terminalTime: 0.8 });

test('buildTraceGeometry preserves signed samples and includes the zero metric line', () => {
  const geometry = buildTraceGeometry({ baseline, trial });

  assert.deepEqual(geometry.xDomain, [0, 1]);
  assert.equal(geometry.runs.length, 2);
  assert.equal(geometry.runs[0].points.length, 3);
  assert.equal(geometry.runs[0].points[1].value, -0.24);
  assert.ok(geometry.yDomain[0] < 0);
  assert.ok(geometry.yDomain[1] > 0);
  assert.ok(geometry.yTicks.some((tick) => tick.value === 0));
  assert.ok(geometry.zeroY >= geometry.plot.top && geometry.zeroY <= geometry.plot.bottom);
});

test('zero-only data receives a finite signed domain and a linear path', () => {
  const geometry = buildTraceGeometry({ baseline: run([
    { t: 0, x: 0 },
    { t: 1, x: 0 },
  ]) });
  const [series] = geometry.runs;

  assert.deepEqual(geometry.yDomain, [-1, 1]);
  assert.equal(series.path.includes('C'), false);
  assert.equal(series.path.includes('Q'), false);
  assert.match(series.path, /^M[0-9.-]+,[0-9.-]+ L[0-9.-]+,[0-9.-]+$/);
});

test('shared x-domain uses the later terminal time without extending the shorter run', () => {
  const geometry = buildTraceGeometry({
    baseline: run([{ t: 0, x: 0 }, { t: 2, x: 0.2 }], { terminalTime: 2 }),
    trial: run([{ t: 0, x: 0 }, { t: 1, x: 0.1 }], { terminalTime: 1 }),
  });
  const [a, b] = geometry.runs;

  assert.deepEqual(geometry.xDomain, [0, 2]);
  assert.equal(a.stopTime, 2);
  assert.equal(b.stopTime, 1);
  assert.equal(b.points.at(-1).t, 1);
  assert.ok(b.points.at(-1).px < geometry.plot.right);
  assert.equal(b.path.includes(`${geometry.plot.right.toFixed(2)},`), false);
});

test('guard endpoint prevents path and event extrapolation beyond the last valid sample', () => {
  const geometry = buildTraceGeometry({
    baseline: run([
      { t: 0, x: 0 },
      { t: 1, x: 0.2 },
      { t: 2, x: 0.9 },
    ], {
      terminalTime: 1,
      events: [
        { id: 'inside', t: 1, label: 'Validity guard' },
        { id: 'outside', t: 2, label: 'Unreplayed event' },
      ],
    }),
  });
  const [series] = geometry.runs;

  assert.deepEqual(series.points.map((point) => point.t), [0, 1]);
  assert.deepEqual(series.events.map((event) => event.id), ['inside']);
  assert.equal(series.stopTime, 1);
});

test('shared x-domain honors terminal labels while paths stop at their recorded endpoints', () => {
  const geometry = buildTraceGeometry({
    baseline: run([{ t: 0, x: 0 }, { t: 1, x: 0.2 }], { terminalTime: 2 }),
  });
  const [series] = geometry.runs;

  assert.deepEqual(geometry.xDomain, [0, 2]);
  assert.equal(series.stopTime, 1);
  assert.ok(series.points.at(-1).px < geometry.plot.right);
});

test('empty inputs produce an inspectable finite geometry without invented samples', () => {
  const geometry = buildTraceGeometry({});

  assert.deepEqual(geometry.runs, []);
  assert.deepEqual(geometry.events, []);
  assert.deepEqual(geometry.xDomain, [0, 0]);
  assert.deepEqual(geometry.yDomain, [-1, 1]);
  assert.equal(geometry.zeroY, (geometry.plot.top + geometry.plot.bottom) / 2);
});

test('nearestSample returns an actual sample and clamps outside the recorded episode', () => {
  const samples = [
    { t: 0, x: 0 },
    { t: 0.4, x: -0.1 },
    { t: 1, x: 0.2 },
  ];
  const source = run(samples);

  assert.equal(nearestSample(source, -2), samples[0]);
  assert.equal(nearestSample(source, 0.31), samples[1]);
  assert.equal(nearestSample(source, 0.8), samples[2]);
  assert.equal(nearestSample(source, 8), samples[2]);
  assert.equal(nearestSample({ samples: [] }, 0), null);
});

test('geometry sorts unsorted source samples without changing exact signed values or sample identity', () => {
  const samples = [
    { t: 0.6, x: -0.125 },
    { t: 0, x: 0.03125 },
    { t: 0.2, x: -0.5 },
  ];
  const geometry = buildTraceGeometry({ baseline: run(samples, { terminalTime: 0.6 }) });

  assert.deepEqual(geometry.runs[0].points.map(({ t, value }) => [t, value]), [
    [0, 0.03125],
    [0.2, -0.5],
    [0.6, -0.125],
  ]);
  assert.equal(geometry.runs[0].points[1].sample, samples[2]);
});

test('event markers retain accessible recorded labels and run identity', () => {
  const geometry = buildTraceGeometry({ baseline, trial });
  const [event] = geometry.events;

  assert.equal(event.id, 'impulse');
  assert.equal(event.runKey, 'baseline');
  assert.equal(event.label, 'Impulse applied');
  assert.equal(event.t, 0);
  assert.equal(event.ariaLabel, 'A / Baseline event: Impulse applied at 0.00 seconds');
});

// A small DOM/RAF boundary fixture; real SVG transforms and CSS transitions are
// independently exercised in trace_dom_checks.py using Chromium.
function traceHarness(t) {
  class Node {
    constructor(name) { this.name = name; this.attributes = new Map(); this.children = []; this.style = {}; this.listeners = new Map(); }
    setAttribute(key, value) { this.attributes.set(key, value); }
    getAttribute(key) { return this.attributes.get(key) ?? null; }
    removeAttribute(key) { this.attributes.delete(key); }
    append(...nodes) { this.children.push(...nodes); }
    replaceChildren(...nodes) { this.children = nodes; }
    querySelectorAll(selector) {
      const key = selector.slice(1, -1);
      return this.children.flatMap((child) => [
        ...(child.attributes.has(key) ? [child] : []), ...child.querySelectorAll(selector),
      ]);
    }
    getTotalLength() { return 280; }
    getComputedTextLength() { return (this.textContent ?? '').length * 7.2; }
    addEventListener(type, callback) { if (!this.listeners.has(type)) this.listeners.set(type, new Set()); this.listeners.get(type).add(callback); }
    removeEventListener(type, callback) { this.listeners.get(type)?.delete(callback); }
    fire(type, key) { for (const callback of this.listeners.get(type) ?? []) callback({ key, stopPropagation() {}, preventDefault() {} }); }
  }
  const previous = { document: globalThis.document, window: globalThis.window };
  const pending = new Map();
  const callbacks = [];
  const cancelled = [];
  globalThis.document = { hidden: false, createElementNS: (_, name) => new Node(name) };
  globalThis.window = {
    requestAnimationFrame(callback) { const id = callbacks.push(callback); pending.set(id, callback); return id; },
    cancelAnimationFrame(id) { cancelled.push(id); pending.delete(id); },
  };
  t.after(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete globalThis[key]; else globalThis[key] = value;
    }
  });
  const svg = new Node('svg');
  const seeks = [];
  let reduced = false;
  const trace = createRecoveryTrace(svg, { onSeek: (time) => seeks.push(time), reducedMotion: () => reduced });
  const source = Object.freeze({
    id: 'frozen', terminalTime: 1,
    samples: Object.freeze([Object.freeze({ t: 0, x: 0 }), Object.freeze({ t: 1, x: 1 })]),
    events: Object.freeze([Object.freeze({ id: 'event', t: 1, label: 'Recorded' })]),
  });
  return { svg, trace, seeks, source, pending, callbacks, cancelled, reduce() { reduced = true; } };
}

test('finishPresentation cancels queued reveal and exposes paths without changing time, data or nodes', (t) => {
  const h = traceHarness(t);
  h.trace.setRuns({ baseline: h.source });
  h.trace.setTime(.5);
  const path = h.svg.querySelectorAll('[data-trace-path]')[0];
  const readout = h.svg.querySelectorAll('[data-trace-readout]')[0];
  const text = readout.textContent;
  const before = JSON.stringify(h.source);
  const callback = h.callbacks.at(-1);
  assert.equal(path.style.strokeDashoffset, '280');
  assert.equal(h.pending.size, 1);
  h.trace.finishPresentation();
  h.trace.finishPresentation();
  assert.equal(h.pending.size, 0);
  assert.deepEqual(h.cancelled, [1]);
  assert.equal(path.style.strokeDashoffset, '');
  assert.equal(path.style.strokeDasharray, '');
  assert.equal(path.style.transition, '');
  callback(); // Even an already-dequeued callback must stay inert.
  assert.equal(path.style.transition, '');
  assert.equal(h.svg.querySelectorAll('[data-trace-path]')[0], path);
  assert.equal(h.svg.querySelectorAll('[data-trace-readout]')[0], readout);
  assert.equal(readout.textContent, text);
  assert.equal(JSON.stringify(h.source), before);
  assert.deepEqual(h.seeks, []);
  h.trace.destroy();
  h.trace.finishPresentation();
});

test('replacing runs cancels old reveals and detached markers cannot seek', (t) => {
  const h = traceHarness(t);
  h.trace.setRuns({ baseline: h.source });
  const path = h.svg.querySelectorAll('[data-trace-path]')[0];
  const marker = h.svg.querySelectorAll('[data-trace-event]')[0];
  const callback = h.callbacks.at(-1);
  h.reduce(); // Replacement must cancel even when no new reveal starts.
  h.trace.setRuns({ baseline: { ...h.source, id: 'replacement' } });
  const oldStyle = JSON.stringify(path.style);
  assert.equal(h.pending.size, 0);
  callback();
  assert.equal(JSON.stringify(path.style), oldStyle);
  marker.fire('click');
  marker.fire('keydown', 'Enter');
  assert.deepEqual(h.seeks, []);
  const live = h.svg.querySelectorAll('[data-trace-event]')[0];
  live.fire('keydown', ' ');
  assert.deepEqual(h.seeks, [1]);
  h.trace.destroy();
});

test('destroyed trace rejects retained marker seeks and already-dequeued reveal callbacks', (t) => {
  const h = traceHarness(t);
  h.trace.setRuns({ baseline: h.source });
  const marker = h.svg.querySelectorAll('[data-trace-event]')[0];
  const path = h.svg.querySelectorAll('[data-trace-path]')[0];
  const callback = h.callbacks.at(-1);
  h.trace.destroy();
  const oldStyle = JSON.stringify(path.style);
  callback();
  marker.fire('click');
  marker.fire('keydown', 'Enter');
  assert.equal(h.pending.size, 0);
  assert.equal(JSON.stringify(path.style), oldStyle);
  assert.deepEqual(h.seeks, []);
});

for (const preference of ['reduced', 'hidden']) {
  test(`queued reveal rechecks ${preference} presentation state`, (t) => {
    const h = traceHarness(t);
    h.trace.setRuns({ baseline: h.source });
    const path = h.svg.querySelectorAll('[data-trace-path]')[0];
    if (preference === 'reduced') h.reduce(); else document.hidden = true;
    h.callbacks.at(-1)();
    assert.equal(path.style.strokeDashoffset, '');
    assert.equal(path.style.strokeDasharray, '');
    assert.equal(path.style.transition, '');
    h.trace.destroy();
  });
}

test('superseded reveal cannot modify detached paths or clear the replacement RAF handle', (t) => {
  const h = traceHarness(t);
  h.trace.setRuns({ baseline: h.source });
  const path = h.svg.querySelectorAll('[data-trace-path]')[0];
  const callback = h.callbacks.at(-1);
  h.trace.setRuns({ baseline: { ...h.source, id: 'next' } });
  const oldStyle = JSON.stringify(path.style);
  callback();
  assert.equal(JSON.stringify(path.style), oldStyle);
  h.trace.destroy();
  assert.equal(h.pending.size, 0);
  assert.deepEqual(h.cancelled, [1, 2]);
});
