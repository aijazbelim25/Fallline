# Recovery trace component

`src/ui/recovery-trace.mjs` is the dependency-free native SVG instrument mounted by `app.mjs` in the evidence rail. It does not import React, Tailwind, Anime.js or Three.js. The application supplies actual baseline/trial run payloads, shared replay time and the effective system-or-user reduced-motion preference; surrounding layout comes from `src/ui/styles.css`.

## Application integration

`updateTrace()` creates the component on `#trace-svg` with `onSeek: setTime` and `reducedMotion: effectiveReducedMotion`, calls `setRuns({ baseline: ui.baseline, trial: ui.trial })`, and synchronizes its cursor. `updateTimeControls()` calls the component's `setTime` as shared replay changes. `clearRunView()` calls `destroy()`, clears the controller reference and removes the trace section on case reset. The integration exists in source; it is not waiting for a chart API marker on `window.__fallline`.

The chart displays recorded reduced-order CoM data from core `fallline-rom-1.0.1`, not joint mechanics from the separate articulated diagnostic `1.0.3`. Neither its SVG paths nor the schematic specimen validate a physical robot.

## API

```js
import { createRecoveryTrace } from './recovery-trace.mjs';

const trace = createRecoveryTrace(document.querySelector('#trace-svg'), {
  onSeek(time) {
    // The caller owns replay state. `time` is always a recorded sample time.
    setTime(time);
  },
  reducedMotion: effectiveReducedMotion, // System preference OR in-app checkbox.
});

trace.setRuns({ baseline, trial });
trace.setTime(currentTime);
// When effective reduction becomes true, or the document becomes hidden:
trace.finishPresentation();
// Later, when the SVG is removed:
trace.destroy();
```

The returned object has exactly these lifecycle methods:

- `setRuns({ baseline, trial })` — replaces the displayed A/B run payloads. `trial` may be `null`.
- `setTime(time)` — updates the authoritative cursor without invoking `onSeek`; this is for caller-owned replay state updates.
- `finishPresentation()` — synchronously cancels pending reveal RAF work and active path transitions, clears dash/transition styles, and exposes every recorded path. Idempotent and safe after destroy; does not seek, change replay time or run data, or rebuild static nodes.
- `destroy()` — removes listeners, SVG content and queued reveal work, and restores the prior role, label, description and tab-index attributes.

The parent owns preference/visibility listeners and must call `finishPresentation()` when manual or OS reduction becomes effective, and when the document becomes hidden. The shared application `cancelMotion()` integration is parent-owned; no app integration is performed by this component repair. The component also rechecks reduction/hidden state in its queued reveal callback and suppresses starting reveals in those states. Finishing does not disable later run-change reveals once presentation is allowed again.

Changed run identities clear hover preview and invalidate old marker closures and reveal callbacks, including callbacks already dequeued before cancellation. Same-run updates retain paths, grid, events and dynamic nodes. Retained detached markers cannot seek after replacement or destruction.

`onSeek` is called only for explicit user seeking: clicking the plot or a marker, pressing an arrow/Home/End key, or activating a marker. Hover is preview-only and never changes replay state.

Seeking intentionally changes replay time; immutability checks must compare run identity, configuration, events and samples, not require time to remain unchanged. Hover checks should additionally require replay time to remain unchanged. Calling the component's `setTime` never invokes `onSeek`, so transport updates do not create a feedback loop.

## Data contract

The component consumes the existing recorded run shape:

```js
{
  id,
  terminalTime,
  samples: [
    { t, x, xi },
    // other solver fields remain untouched
  ],
  events: [
    { id, t, type, label, detail, constraint },
  ],
}
```

The default metric is recorded `x` (center-of-mass position, metres). `buildTraceGeometry` can also build `xi` when a caller explicitly requests it:

```js
const geometry = buildTraceGeometry({ baseline, trial }, {
  metric: 'xi',
  metricUnit: 'm',
});
```

The mounted recovery trace uses `x(t)` by default to keep the primary comparison legible. It does not derive, smooth, invent, or extrapolate values.

## Geometry and guard behavior

`buildTraceGeometry({ baseline, trial }, options)` is pure and returns deterministic render-ready geometry for Node tests and other non-DOM consumers.

- The shared x-domain is `[0, max(run.terminalTime)]`, falling back to the last finite sample time when a run has no terminal label.
- A run ends at the earlier of its declared `terminalTime` and its final finite metric sample. This prevents a validity guard or missing data from being drawn as a continuation.
- Every plotted point is a source sample. Paths use only `M`/`L` segments; there is no smoothing.
- The y-domain includes zero and expands symmetrically for zero-only data, so signed traces retain their sign and zero traces remain visible.
- Event markers are clipped to each run's actual plotted end and carry concise accessible labels.
- Empty or partial runs produce an inspectable empty state rather than fake points.

`nearestSample(run, time)` returns the nearest actual source sample, clamped to the run's recorded samples. It never returns an interpolated object.

## Interaction and accessibility

- The SVG has a native focus target, an accessible title/description, and a concise text equivalent in the SVG description.
- `ArrowLeft`/`ArrowRight` move through the union of recorded sample times. `Home` and `End` seek the first and last recorded samples.
- Pointer movement shows a muted preview marker. It is visually distinct from the chartreuse authoritative cursor.
- Click/tap seeks the nearest actual sample and calls `onSeek(actualSample.t)`. Pointer coordinates use the inverse SVG screen CTM, including horizontal/vertical letterboxing and transformed SVGs; hover uses the same conversion. A missing/noninvertible transform cannot seek.
- Logged event markers are focusable SVG controls with labels containing run, event, and recorded time.
- Cursor/readout values are tied to recorded samples; no y-domain tween is used, preventing labels from disagreeing with data.
- Run-change reveal uses a single queued frame followed by a 360 ms CSS path transition, only when a run identity changes. `reducedMotion()` and document visibility gate starting/queued reveals while leaving interaction available. `finishPresentation()` completes active or queued reveals immediately; built-bundle acceptance of parent listeners remains parent-owned.

## Visual reference

The composition takes high-level interaction cues from Bklit UI's official Line Chart documentation: composable chart layers, clear axes, event markers, and a separate reveal gesture rather than replaying entry on every data update. This module is an original native SVG implementation; it does not copy Bklit source, assets, or runtime code. The reference URL is <https://bklit.com/docs/components/line-chart>.

The component preserves a `320 × 206` view box, fluid SVG width and inline 206 px height, with 12-unit instrument text. Host CSS may constrain the rendered height independently; pointer conversion uses the actual screen transform rather than assuming a CSS width/height ratio. Narrow-layout legibility remains a visual-QA check, not a guarantee inferred from these dimensions.

## Verification

Run the focused pure-geometry suite:

```sh
node --test tests/ui-recovery-trace.test.mjs
```

The suite covers signed and zero traces, empty input, unequal run ends, guard truncation/no extrapolation, nearest recorded samples, accessible event geometry, queued reveal completion, frozen-data/time/node preservation, stale callbacks/markers, and reduction/hidden-state rechecks.

Run the real Chromium DOM/transition regressions and full Node suite:

```sh
py -3.12 tests/trace_dom_checks.py
npm test
```

`--pointer-only` limits the browser script to its existing persistence/keyboard/click checks plus horizontal/vertical letterboxing, transformed endpoint/interior click and hover checks, and changed-run preview reset. The full script additionally starts a real native CSS reveal before finishing it, checks immediate computed visibility, and checks that it stays finished without changing frozen recorded data, time or static nodes. Exact RED/GREEN evidence and source identities are recorded in `reports/trace-review-fix.md`.

The historical `reports/local-integrated-motion-green/report.json` contains a mounted-chart/keyboard/hover probe whose overall result was `fail`: 37/40 assertions passed and 3 failed in Chromium. One chart immutability assertion also compared intentional replay-time changes after seeking. That historical report is not overwritten by this repair. The isolated Chromium component regressions pass, and the integration owner subsequently rebuilt and passed the full-app three-engine motion/browser/layout/accessibility gates. See [VISUAL_QA.md](VISUAL_QA.md) for the current counts and their limits; component and application evidence remain distinct.
