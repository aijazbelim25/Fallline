const SVG_NS = 'http://www.w3.org/2000/svg';
const EPSILON = 1e-9;
const DEFAULT_WIDTH = 320;
const DEFAULT_HEIGHT = 206;
const DEFAULT_PLOT = Object.freeze({ left: 42, right: 312, top: 40, bottom: 166 });
const COLORS = Object.freeze({
  paper: '#f2f3ef',
  ink: '#18292c',
  muted: '#54686a',
  rule: '#c8d2cc',
  zero: '#9aa9a1',
  baseline: '#18292c',
  trial: '#176d75',
  selected: '#66862a',
  preview: '#8b9c91',
});

let instanceCount = 0;

const finite = (value) => typeof value === 'number' && Number.isFinite(value);
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const cleanZero = (value) => Math.abs(value) < EPSILON ? 0 : value;

function decimalPlaces(step) {
  if (!finite(step) || step === 0) return 0;
  const exponent = Math.floor(Math.log10(Math.abs(step)));
  return Math.max(0, Math.min(6, -exponent + (Math.abs(step / (10 ** exponent)) % 1 ? 1 : 0)));
}

function numberText(value, digits = 2) {
  if (!finite(value)) return '—';
  const rounded = cleanZero(value);
  return rounded.toFixed(digits).replace(/\.0+$/, '').replace(/(\.\d*?)0+$/, '$1');
}

function fixedText(value, digits = 2) {
  return finite(value) ? cleanZero(value).toFixed(digits) : '—';
}

function niceStep(rawStep) {
  if (!finite(rawStep) || rawStep <= 0) return 1;
  const exponent = Math.floor(Math.log10(rawStep));
  const fraction = rawStep / (10 ** exponent);
  const niceFraction = fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 5 ? 5 : 10;
  return niceFraction * (10 ** exponent);
}

function makeTicks(minimum, maximum, count = 5) {
  if (!finite(minimum) || !finite(maximum)) return [0];
  if (Math.abs(maximum - minimum) < EPSILON) return [cleanZero(minimum)];
  const step = niceStep((maximum - minimum) / Math.max(1, count - 1));
  const start = Math.ceil((minimum - EPSILON) / step) * step;
  const end = Math.floor((maximum + EPSILON) / step) * step;
  const ticks = [];
  for (let value = start, index = 0; value <= end + step * 0.01 && index < 100; value += step, index += 1) {
    ticks.push(cleanZero(Number(value.toFixed(12))));
  }
  if (!ticks.some((value) => Math.abs(value) < EPSILON) && minimum <= 0 && maximum >= 0) ticks.push(0);
  return [...new Set(ticks)].sort((a, b) => a - b);
}

function runEntries({ baseline = null, trial = null } = {}) {
  return [
    { key: 'baseline', run: baseline, label: 'A / Baseline', color: COLORS.baseline },
    { key: 'trial', run: trial, label: 'B / Trial', color: COLORS.trial },
  ].filter(({ run }) => run && typeof run === 'object');
}

function valueForSample(sample, metric) {
  return finite(sample?.[metric]) ? sample[metric] : null;
}

function samplesForRun(run, metric = 'x') {
  if (!Array.isArray(run?.samples)) return [];
  const terminal = finite(run.terminalTime) ? Math.max(0, run.terminalTime) : Infinity;
  return run.samples
    .map((sample, index) => ({ sample, index }))
    .filter(({ sample }) => finite(sample?.t) && sample.t >= 0 && sample.t <= terminal + EPSILON && valueForSample(sample, metric) !== null)
    .sort((a, b) => a.sample.t - b.sample.t || a.index - b.index)
    .map(({ sample }) => sample);
}

function domainForValues(values) {
  if (!values.length) return [-1, 1];
  let minimum = Math.min(0, ...values);
  let maximum = Math.max(0, ...values);
  if (Math.abs(maximum - minimum) < EPSILON) {
    const radius = Math.max(1, Math.abs(maximum) * 0.2);
    return [-radius, radius];
  }
  const pad = (maximum - minimum) * 0.08;
  minimum -= pad;
  maximum += pad;
  const step = niceStep((maximum - minimum) / 4);
  minimum = Math.floor(minimum / step) * step;
  maximum = Math.ceil(maximum / step) * step;
  return [cleanZero(Number(minimum.toFixed(12))), cleanZero(Number(maximum.toFixed(12)))];
}

function scaleX(time, xDomain, plot) {
  const span = xDomain[1] - xDomain[0];
  return plot.left + (span > EPSILON ? (time - xDomain[0]) / span : 0) * (plot.right - plot.left);
}

function scaleY(value, yDomain, plot) {
  const span = yDomain[1] - yDomain[0];
  return plot.bottom - (value - yDomain[0]) / span * (plot.bottom - plot.top);
}

function linePath(points) {
  return points.map((point, index) => `${index ? 'L' : 'M'}${point.px.toFixed(2)},${point.py.toFixed(2)}`).join(' ');
}

function actualTerminalTime(run, metric) {
  const samples = samplesForRun(run, metric);
  return samples.length ? samples[samples.length - 1].t : 0;
}

function eventLabel(event) {
  return String(event?.label ?? event?.type ?? 'Recorded event');
}

function buildAccessibleText(series, metricLabel, metricUnit) {
  if (!series.length || !series.some((item) => item.points.length)) return `No recorded ${metricLabel} samples.`;
  return series.map((item) => {
    if (!item.points.length) return `${item.label}: no recorded ${metricLabel} samples.`;
    const first = item.points[0];
    const last = item.points[item.points.length - 1];
    return `${item.label}: ${item.points.length} recorded ${metricLabel} samples from ${fixedText(first.t)} to ${fixedText(last.t)} seconds; final ${metricLabel} ${numberText(last.value)} ${metricUnit}.`;
  }).join(' ');
}

/**
 * Build the deterministic, render-ready geometry for the recovery trace.
 * No values are interpolated or extrapolated: every point comes from a run sample.
 */
export function buildTraceGeometry({ baseline = null, trial = null } = {}, options = {}) {
  const metric = options.metric === 'xi' ? 'xi' : 'x';
  const metricLabel = metric === 'xi' ? 'ξ(t)' : 'x(t)';
  const metricUnit = options.metricUnit ?? 'm';
  const width = finite(options.width) && options.width > 0 ? options.width : DEFAULT_WIDTH;
  const height = finite(options.height) && options.height > 0 ? options.height : DEFAULT_HEIGHT;
  const sourcePlot = options.plot ?? DEFAULT_PLOT;
  const plot = Object.freeze({
    left: sourcePlot.left ?? DEFAULT_PLOT.left,
    right: sourcePlot.right ?? DEFAULT_PLOT.right,
    top: sourcePlot.top ?? DEFAULT_PLOT.top,
    bottom: sourcePlot.bottom ?? DEFAULT_PLOT.bottom,
  });
  const entries = runEntries({ baseline, trial });
  const rawSeries = entries.map(({ key, run, label, color }) => ({
    key,
    run,
    label,
    color,
    sourceSamples: samplesForRun(run, metric),
  }));
  const xDomain = [0, Math.max(0, ...rawSeries.map((series) => finite(series.run.terminalTime)
    ? Math.max(0, series.run.terminalTime)
    : actualTerminalTime(series.run, metric)))];
  const values = rawSeries.flatMap((series) => series.sourceSamples.map((sample) => sample[metric]));
  const yDomain = domainForValues(values);
  const yTicks = makeTicks(yDomain[0], yDomain[1], 5);
  const xTicks = xDomain[1] <= EPSILON
    ? [0]
    : Array.from({ length: 5 }, (_, index) => cleanZero(Number((xDomain[1] * index / 4).toFixed(12))));
  const toPoint = (sample) => ({
    sample,
    t: sample.t,
    value: sample[metric],
    px: scaleX(sample.t, xDomain, plot),
    py: scaleY(sample[metric], yDomain, plot),
  });
  const runs = rawSeries.map((series) => {
    const points = series.sourceSamples.map(toPoint);
    const stopTime = points.length ? points[points.length - 1].t : 0;
    const events = (Array.isArray(series.run.events) ? series.run.events : [])
      .filter((event) => finite(event?.t) && event.t >= 0 && event.t <= stopTime + EPSILON)
      .slice()
      .sort((a, b) => a.t - b.t)
      .map((event) => ({
        ...event,
        runKey: series.key,
        runLabel: series.label,
        label: eventLabel(event),
        t: event.t,
        px: scaleX(event.t, xDomain, plot),
        ariaLabel: `${series.label} event: ${eventLabel(event)} at ${fixedText(event.t)} seconds`,
      }));
    return {
      key: series.key,
      label: series.label,
      color: series.color,
      points,
      path: linePath(points),
      events,
      stopTime,
    };
  });
  const events = runs.flatMap((series) => series.events);
  return {
    width,
    height,
    plot,
    metric,
    metricLabel,
    metricUnit,
    xDomain,
    yDomain,
    xTicks: xTicks.map((value) => ({ value, px: scaleX(value, xDomain, plot), label: `${numberText(value)} s` })),
    yTicks: yTicks.map((value) => ({ value, py: scaleY(value, yDomain, plot), label: numberText(value) })),
    zeroY: scaleY(0, yDomain, plot),
    runs,
    events,
    accessibleText: buildAccessibleText(runs, metricLabel, metricUnit),
  };
}

/** Return the nearest recorded sample, never a synthetic/interpolated value. */
export function nearestSample(run, time, metric = 'x') {
  if (!finite(time)) return null;
  const samples = samplesForRun(run, metric);
  if (!samples.length) return null;
  let best = samples[0];
  let bestDistance = Math.abs(best.t - time);
  for (let index = 1; index < samples.length; index += 1) {
    const candidate = samples[index];
    const distance = Math.abs(candidate.t - time);
    if (distance < bestDistance) {
      best = candidate;
      bestDistance = distance;
    }
  }
  return best;
}

function nearestPoint(geometry, timeOrPx, byPixel = false) {
  let best = null;
  let bestDistance = Infinity;
  for (const series of geometry.runs) {
    const points = series.points;
    let low = 0;
    let high = points.length;
    while (low < high) {
      const middle = (low + high) >>> 1;
      const coordinate = byPixel ? points[middle].px : points[middle].t;
      if (coordinate < timeOrPx) low = middle + 1;
      else high = middle;
    }
    const before = points[low - 1];
    const after = points[low];
    let point = after;
    if (!after || (before && Math.abs((byPixel ? before.px : before.t) - timeOrPx)
      <= Math.abs((byPixel ? after.px : after.t) - timeOrPx))) point = before;
    if (!point) continue;
    const distance = Math.abs((byPixel ? point.px : point.t) - timeOrPx);
    if (distance < bestDistance) {
      best = { ...point, runKey: series.key, runLabel: series.label, color: series.color };
      bestDistance = distance;
    }
  }
  return best;
}

function uniqueSampleTimes(geometry) {
  return [...new Set(geometry.runs.flatMap((series) => series.points.map((point) => point.t)))].sort((a, b) => a - b);
}

function createSvgElement(name, attributes = {}, text = null) {
  const node = document.createElementNS(SVG_NS, name);
  for (const [key, value] of Object.entries(attributes)) {
    if (value !== null && value !== undefined) node.setAttribute(key, String(value));
  }
  if (text !== null) node.textContent = text;
  return node;
}

function appendText(parent, attributes, text) {
  const node = createSvgElement('text', attributes, text);
  parent.append(node);
  return node;
}

function addTitleAndDescription(svg, geometry, titleId, descId) {
  const title = createSvgElement('title', { id: titleId }, `Recovery trace: recorded center-of-mass ${geometry.metricLabel} over time`);
  const description = createSvgElement('desc', { id: descId }, `${geometry.accessibleText} Use ArrowLeft and ArrowRight to seek recorded samples; Home and End move to the first and last recorded sample. Click the trace to seek the nearest recorded sample.`);
  svg.append(title, description);
}

function sampleSummary(geometry, time) {
  const selected = nearestPoint(geometry, time);
  if (!selected) return `No recorded ${geometry.metricLabel} sample`;
  const values = geometry.runs.map((series) => {
    const point = nearestPoint({ runs: [series] }, time);
    const last = series.points.at(-1);
    if (!point || !last || time > last.t + EPSILON) return `${series.key === 'baseline' ? 'A' : 'B'} ended ${fixedText(last?.t ?? 0)} s`;
    return `${series.key === 'baseline' ? 'A' : 'B'} ${numberText(point.value)} ${geometry.metricUnit}`;
  });
  return `t ${fixedText(selected.t)} s · ${values.join(' · ')}`;
}

function setInlineStyle(node, styles) {
  for (const [key, value] of Object.entries(styles)) node.style[key] = value;
}

/**
 * Mount a native SVG recovery trace onto an existing SVG element.
 * The component owns only the SVG contents and inline presentation needed for its size.
 */
export function createRecoveryTrace(svg, { onSeek = () => {}, reducedMotion = () => false } = {}) {
  if (!svg || typeof svg.append !== 'function' || typeof svg.addEventListener !== 'function') {
    throw new TypeError('createRecoveryTrace requires an SVG element');
  }
  if (typeof onSeek !== 'function') throw new TypeError('onSeek must be a function');
  if (typeof reducedMotion !== 'function') throw new TypeError('reducedMotion must be a function');

  const instanceId = `recovery-trace-${++instanceCount}`;
  const titleId = `${instanceId}-title`;
  const descId = `${instanceId}-description`;
  const clipId = `${instanceId}-clip`;
  let runs = { baseline: null, trial: null };
  let geometry = buildTraceGeometry(runs);
  let recordedSampleTimes = uniqueSampleTimes(geometry);
  let dynamicNodes = null;
  let selectedTime = 0;
  let previewPoint = null;
  let destroyed = false;
  let animationFrame = null;
  let animationGeneration = 0;
  let renderGeneration = 0;
  let previousRunIdentity = { baseline: null, trial: null };

  const oldRole = svg.getAttribute('role');
  const oldLabel = svg.getAttribute('aria-label');
  const oldLabelledBy = svg.getAttribute('aria-labelledby');
  const oldDescribedBy = svg.getAttribute('aria-describedby');
  const oldTabIndex = svg.getAttribute('tabindex');

  svg.setAttribute('viewBox', `0 0 ${DEFAULT_WIDTH} ${DEFAULT_HEIGHT}`);
  svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
  svg.setAttribute('role', 'group');
  svg.setAttribute('aria-labelledby', `${titleId} ${descId}`);
  svg.removeAttribute('aria-label');
  svg.setAttribute('tabindex', '0');
  setInlineStyle(svg, { display: 'block', width: '100%', height: `${DEFAULT_HEIGHT}px`, touchAction: 'pan-y' });

  function clearAnimation() {
    animationGeneration += 1;
    if (animationFrame !== null && typeof window !== 'undefined' && typeof window.cancelAnimationFrame === 'function') {
      window.cancelAnimationFrame(animationFrame);
    }
    animationFrame = null;
  }

  function finishPresentation() {
    if (destroyed) return;
    clearAnimation();
    for (const path of svg.querySelectorAll('[data-trace-path]')) {
      setInlineStyle(path, { transition: '', strokeDasharray: '', strokeDashoffset: '' });
      // Clearing inline styles alone can leave an active CSS transition effect.
      for (const animation of path.getAnimations?.() ?? []) animation.cancel();
    }
  }

  function animatePaths(root, shouldAnimate) {
    const paths = [...root.querySelectorAll('[data-trace-path]')];
    if (!shouldAnimate || Boolean(reducedMotion()) || document.hidden || typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') return;
    clearAnimation();
    const generation = animationGeneration;
    for (const path of paths) {
      let length = 0;
      try { length = path.getTotalLength(); } catch { length = 0; }
      if (!length) continue;
      path.style.strokeDasharray = `${length}`;
      path.style.strokeDashoffset = `${length}`;
      path.style.transition = 'none';
    }
    animationFrame = window.requestAnimationFrame(() => {
      if (destroyed || generation !== animationGeneration) return;
      animationFrame = null;
      if (Boolean(reducedMotion()) || document.hidden) {
        finishPresentation();
        return;
      }
      for (const path of paths) {
        path.style.transition = 'stroke-dashoffset 360ms cubic-bezier(.2,.7,.2,1)';
        path.style.strokeDashoffset = '0';
      }
    });
  }

  function updateDynamic() {
    if (destroyed || !dynamicNodes) return;
    selectedTime = finite(selectedTime) ? clamp(selectedTime, geometry.xDomain[0], geometry.xDomain[1]) : 0;
    const cursorX = scaleX(selectedTime, geometry.xDomain, geometry.plot);
    dynamicNodes.cursorLine.setAttribute('x1', String(cursorX));
    dynamicNodes.cursorLine.setAttribute('x2', String(cursorX));
    for (const series of geometry.runs) {
      const node = dynamicNodes.cursorPoints.get(series.key);
      const last = series.points.at(-1);
      const point = last && selectedTime <= last.t + EPSILON ? nearestPoint({ runs: [series] }, selectedTime) : null;
      if (!node) continue;
      node.style.display = point ? '' : 'none';
      if (point) {
        node.setAttribute('cx', String(point.px));
        node.setAttribute('cy', String(point.py));
      }
    }
    if (previewPoint) {
      dynamicNodes.preview.style.display = '';
      dynamicNodes.previewLine.setAttribute('x1', String(previewPoint.px));
      dynamicNodes.previewLine.setAttribute('x2', String(previewPoint.px));
      dynamicNodes.previewCircle.setAttribute('cx', String(previewPoint.px));
      dynamicNodes.previewCircle.setAttribute('cy', String(previewPoint.py));
      dynamicNodes.previewLabel.textContent = `preview ${fixedText(previewPoint.t)} s`;
      const labelWidth = dynamicNodes.previewLabel.getComputedTextLength?.() ?? dynamicNodes.previewLabel.textContent.length * 7.2;
      dynamicNodes.previewLabel.setAttribute('x', String(clamp(previewPoint.px + 6, geometry.plot.left, geometry.plot.right - labelWidth)));
    } else {
      dynamicNodes.preview.style.display = 'none';
    }
    dynamicNodes.readout.textContent = sampleSummary(geometry, selectedTime);
  }

  function renderStatic({ animate = false } = {}) {
    if (destroyed) return;
    clearAnimation();
    const generation = ++renderGeneration;
    selectedTime = finite(selectedTime) ? clamp(selectedTime, geometry.xDomain[0], geometry.xDomain[1]) : 0;
    svg.replaceChildren();
    addTitleAndDescription(svg, geometry, titleId, descId);
    const layer = createSvgElement('g', { 'data-trace-layer': 'true' });
    const clip = createSvgElement('clipPath', { id: clipId });
    clip.append(createSvgElement('rect', {
      x: geometry.plot.left,
      y: geometry.plot.top,
      width: geometry.plot.right - geometry.plot.left,
      height: geometry.plot.bottom - geometry.plot.top,
    }));
    const defs = createSvgElement('defs');
    defs.append(clip);
    layer.append(defs);

    const grid = createSvgElement('g', { 'aria-hidden': 'true', 'data-trace-grid': 'true' });
    for (const tick of geometry.yTicks) {
      grid.append(createSvgElement('line', {
        x1: geometry.plot.left,
        x2: geometry.plot.right,
        y1: tick.py,
        y2: tick.py,
        stroke: Math.abs(tick.value) < EPSILON ? COLORS.zero : COLORS.rule,
        'stroke-width': Math.abs(tick.value) < EPSILON ? 1.2 : 0.7,
        'stroke-dasharray': Math.abs(tick.value) < EPSILON ? null : '2 4',
      }));
      appendText(grid, {
        x: geometry.plot.left - 7,
        y: tick.py + 3.5,
        fill: COLORS.muted,
        'font-family': 'IBM Plex Mono, ui-monospace, monospace',
        'font-size': 12,
        'text-anchor': 'end',
      }, tick.label);
    }
    for (const tick of geometry.xTicks) {
      grid.append(createSvgElement('line', {
        x1: tick.px,
        x2: tick.px,
        y1: geometry.plot.bottom,
        y2: geometry.plot.bottom + 4,
        stroke: COLORS.muted,
        'stroke-width': 0.8,
      }));
      appendText(grid, {
        x: tick.px,
        y: geometry.plot.bottom + 17,
        fill: COLORS.muted,
        'font-family': 'IBM Plex Mono, ui-monospace, monospace',
        'font-size': 12,
        'text-anchor': Math.abs(tick.value - geometry.xDomain[0]) <= EPSILON ? 'start' : Math.abs(tick.value - geometry.xDomain[1]) <= EPSILON ? 'end' : 'middle',
      }, tick.label);
    }
    layer.append(grid);

    const labels = createSvgElement('g', { 'aria-hidden': 'true' });
    appendText(labels, {
      x: geometry.plot.left,
      y: 13,
      fill: COLORS.muted,
      'font-family': 'IBM Plex Mono, ui-monospace, monospace',
      'font-size': 12,
    }, `${geometry.metricLabel} · ${geometry.metricUnit}`);
    appendText(labels, {
      x: geometry.plot.right,
      y: geometry.plot.bottom + 29,
      fill: COLORS.muted,
      'font-family': 'IBM Plex Mono, ui-monospace, monospace',
      'font-size': 12,
      'text-anchor': 'end',
    }, 'time · s');
    let legendX = geometry.plot.left + 64;
    for (const series of geometry.runs) {
      const legendLine = createSvgElement('line', { x1: legendX, x2: legendX + 12, y1: 10, y2: 10, stroke: series.color, 'stroke-width': 2 });
      labels.append(legendLine);
      appendText(labels, { x: legendX + 16, y: 13, fill: series.color, 'font-size': 12 }, series.label);
      legendX += series.label.length * 6 + 28;
    }
    layer.append(labels);

    const paths = createSvgElement('g', { 'clip-path': `url(#${clipId})`, 'aria-hidden': 'true' });
    for (const series of geometry.runs) {
      if (!series.path) continue;
      paths.append(createSvgElement('path', {
        d: series.path,
        fill: 'none',
        stroke: series.color,
        'stroke-width': series.key === 'trial' ? 2.1 : 1.8,
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
        'vector-effect': 'non-scaling-stroke',
        'data-trace-path': series.key,
      }));
    }
    layer.append(paths);

    const markers = createSvgElement('g', { 'data-trace-events': 'true' });
    for (const event of geometry.events) {
      const group = createSvgElement('g', {
        role: 'button',
        tabindex: 0,
        'data-trace-event': event.id ?? `${event.runKey}-${event.t}`,
        'aria-label': event.ariaLabel,
        'aria-keyshortcuts': 'Enter Space',
        style: 'cursor:pointer',
      });
      group.append(
        createSvgElement('line', { x1: event.px, x2: event.px, y1: geometry.plot.top, y2: geometry.plot.bottom, stroke: COLORS.muted, 'stroke-width': 0.8, 'stroke-dasharray': '2 3', opacity: 0.75 }),
        createSvgElement('circle', { cx: event.px, cy: geometry.plot.top, r: 3.2, fill: COLORS.paper, stroke: event.runKey === 'trial' ? COLORS.trial : COLORS.ink, 'stroke-width': 1.3 }),
      );
      group.append(createSvgElement('title', {}, event.ariaLabel));
      const seekEvent = () => {
        if (!destroyed && generation === renderGeneration) seekNearestAtTime(event.t);
      };
      group.addEventListener('click', (eventObject) => { eventObject.stopPropagation(); seekEvent(); });
      group.addEventListener('keydown', (eventObject) => {
        if (eventObject.key === 'Enter' || eventObject.key === ' ') {
          eventObject.preventDefault();
          eventObject.stopPropagation();
          seekEvent();
        }
      });
      markers.append(group);
    }
    layer.append(markers);

    const cursor = createSvgElement('g', { 'data-trace-cursor': 'true', 'aria-hidden': 'true' });
    const cursorLine = createSvgElement('line', {
      x1: geometry.plot.left,
      x2: geometry.plot.left,
      y1: geometry.plot.top,
      y2: geometry.plot.bottom,
      stroke: COLORS.selected,
      'stroke-width': 1.5,
    });
    const cursorPoints = new Map();
    cursor.append(cursorLine);
    for (const series of geometry.runs) {
      const point = createSvgElement('circle', {
        r: 3.2,
        fill: COLORS.selected,
        stroke: COLORS.paper,
        'stroke-width': 1.2,
      });
      cursorPoints.set(series.key, point);
      cursor.append(point);
    }
    layer.append(cursor);

    const preview = createSvgElement('g', { 'data-trace-preview': 'true', 'aria-hidden': 'true', style: 'display:none' });
    const previewLine = createSvgElement('line', {
      x1: geometry.plot.left,
      x2: geometry.plot.left,
      y1: geometry.plot.top,
      y2: geometry.plot.bottom,
      stroke: COLORS.preview,
      'stroke-width': 1,
      'stroke-dasharray': '1 3',
    });
    const previewCircle = createSvgElement('circle', {
      cx: geometry.plot.left,
      cy: geometry.plot.top,
      r: 3.8,
      fill: COLORS.paper,
      stroke: COLORS.preview,
      'stroke-width': 1.2,
    });
    const previewLabel = createSvgElement('text', {
      x: geometry.plot.left,
      y: geometry.plot.top + 12,
      fill: COLORS.muted,
      'font-family': 'IBM Plex Mono, ui-monospace, monospace',
      'font-size': 12,
    });
    preview.append(previewLine, previewCircle, previewLabel);
    layer.append(preview);

    const readout = createSvgElement('text', {
      x: geometry.plot.right,
      y: 30,
      fill: COLORS.ink,
      'font-family': 'IBM Plex Mono, ui-monospace, monospace',
      'font-size': 12,
      'text-anchor': 'end',
      role: 'status',
      'aria-live': 'polite',
      'data-trace-readout': 'true',
    });
    layer.append(readout);
    dynamicNodes = { cursorLine, cursorPoints, preview, previewLine, previewCircle, previewLabel, readout };

    if (!geometry.runs.some((series) => series.points.length)) {
      appendText(layer, { x: (geometry.plot.left + geometry.plot.right) / 2, y: (geometry.plot.top + geometry.plot.bottom) / 2, fill: COLORS.muted, 'font-size': 11, 'text-anchor': 'middle' }, `No recorded ${geometry.metricLabel} samples`);
    }
    svg.append(layer);
    animatePaths(layer, animate);
    updateDynamic();
  }

  function pointFromPointer(eventObject) {
    if (destroyed) return null;
    const matrix = svg.getScreenCTM();
    if (!matrix) return null;
    const pointer = svg.createSVGPoint();
    pointer.x = eventObject.clientX;
    pointer.y = eventObject.clientY;
    let local;
    try { local = pointer.matrixTransform(matrix.inverse()); } catch { return null; }
    return finite(local.x) ? nearestPoint(geometry, local.x, true) : null;
  }

  function seekNearestAtTime(time) {
    if (destroyed) return null;
    const point = nearestPoint(geometry, time);
    if (!point) return null;
    selectedTime = point.t;
    previewPoint = null;
    updateDynamic();
    onSeek(point.t);
    return point;
  }

  function onPointerMove(eventObject) {
    const point = pointFromPointer(eventObject);
    if (!point) return;
    if (!previewPoint || previewPoint.t !== point.t || previewPoint.runKey !== point.runKey) {
      previewPoint = point;
      updateDynamic();
    }
  }

  function onPointerLeave() {
    if (previewPoint) {
      previewPoint = null;
      updateDynamic();
    }
  }

  function onClick(eventObject) {
    if (eventObject.target.closest?.('[data-trace-event]')) return;
    const point = pointFromPointer(eventObject);
    if (point) seekNearestAtTime(point.t);
  }

  function onKeyDown(eventObject) {
    const times = recordedSampleTimes;
    if (!times.length || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(eventObject.key)) return;
    let nextTime;
    if (eventObject.key === 'Home') nextTime = times[0];
    else if (eventObject.key === 'End') nextTime = times.at(-1);
    else {
      const currentIndex = times.reduce((best, value, index) => Math.abs(value - selectedTime) < Math.abs(times[best] - selectedTime) ? index : best, 0);
      const direction = eventObject.key === 'ArrowRight' ? 1 : -1;
      nextTime = times[clamp(currentIndex + direction, 0, times.length - 1)];
    }
    if (nextTime === selectedTime) return;
    eventObject.preventDefault();
    seekNearestAtTime(nextTime);
  }

  svg.addEventListener('pointermove', onPointerMove);
  svg.addEventListener('pointerleave', onPointerLeave);
  svg.addEventListener('click', onClick);
  svg.addEventListener('keydown', onKeyDown);
  renderStatic();

  return {
    setRuns(nextRuns = {}) {
      if (destroyed) return;
      const next = { baseline: nextRuns.baseline ?? null, trial: nextRuns.trial ?? null };
      let changed = false;
      for (const key of ['baseline', 'trial']) {
        const identity = next[key]?.id ?? next[key] ?? null;
        if (identity !== previousRunIdentity[key]) changed = true;
        previousRunIdentity[key] = identity;
      }
      runs = next;
      if (changed) {
        previewPoint = null;
        geometry = buildTraceGeometry(runs);
        recordedSampleTimes = uniqueSampleTimes(geometry);
        renderStatic({ animate: Boolean(next.baseline) || Boolean(next.trial) });
      } else {
        updateDynamic();
      }
    },
    setTime(time) {
      if (destroyed || !finite(time)) return;
      selectedTime = clamp(time, geometry.xDomain[0], geometry.xDomain[1]);
      previewPoint = null;
      updateDynamic();
    },
    finishPresentation,
    destroy() {
      if (destroyed) return;
      destroyed = true;
      clearAnimation();
      svg.removeEventListener('pointermove', onPointerMove);
      svg.removeEventListener('pointerleave', onPointerLeave);
      svg.removeEventListener('click', onClick);
      svg.removeEventListener('keydown', onKeyDown);
      svg.replaceChildren();
      if (oldRole === null) svg.removeAttribute('role'); else svg.setAttribute('role', oldRole);
      if (oldLabel === null) svg.removeAttribute('aria-label'); else svg.setAttribute('aria-label', oldLabel);
      if (oldLabelledBy === null) svg.removeAttribute('aria-labelledby'); else svg.setAttribute('aria-labelledby', oldLabelledBy);
      if (oldDescribedBy === null) svg.removeAttribute('aria-describedby'); else svg.setAttribute('aria-describedby', oldDescribedBy);
      if (oldTabIndex === null) svg.removeAttribute('tabindex'); else svg.setAttribute('tabindex', oldTabIndex);
    },
  };
}

export { COLORS as TRACE_COLORS };
