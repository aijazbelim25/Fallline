# Integrated UI motion and trace review

## Verdict

Three remaining **P2 correctness/accessibility blockers** are confirmed below. None is evidence of scientific run mutation or an unbounded performance loop. Production files, tests, dependencies, configuration, and Git state were not edited by this review.

This is a bounded source review with focused reproductions, not a fresh full-app acceptance run. The parent owns fixes and acceptance-test refinements.

## Source identity and scope

All times are UTC on **2026-12-01**. Line references below use the second app snapshot; the trace/state line numbers did not change during review.

| File | Read time | SHA-256 |
| --- | --- | --- |
| `src/ui/app.mjs`, snapshot 1 | 15:22:20.569870 | `d83b0cd3016980d92f0026b37aa5aae3f339dffab368b1e95464cb97cd72fad5` |
| `src/ui/app.mjs`, snapshot 2 | 15:34:47.238629 | `8f9cb6388ef97a011e8a873eebd455ba919c5d49facf4aa93c692e66b4eef835` |
| `src/ui/presentation-motion.mjs` | 15:22:20.570812 | `6dfaf8741ab962b66f9730eab1d34336adaa693d7a25c9540ff49a3f4d7fca6d` |
| `src/ui/recovery-trace.mjs` | 15:22:20.570948 | `422ffc880e4260af0c4153263aa3694d59f4f3dae6c80614d3099f302d9b5ed9` |
| `src/ui/state.mjs` | 15:22:20.571683 | `e5750623e038ea9e7289ed744acbeb0b16a6ff09595f1b53d54c2d9e73fadafc` |

At **15:38:41 UTC**, all four files still matched their latest identities above. The app changed under review; the parent added hidden-document drawing guards, drew directly inside `playFrame`, and suppressed/paused motion scheduling on hide. Findings superseded by that change are not listed as current blockers.

Reviewed relevant tests: `tests/ui-state.test.mjs`, `tests/ui-recovery-trace.test.mjs`, `tests/trace_dom_checks.py`, and `tests/motion_checks.py`; also inspected the supplied `reports/local-integrated-motion-green/report.json`, relevant CSS, worker transport, and the installed Anime.js engine/completion implementation.

`git rev-parse --verify HEAD` returned **exit 128, “Needed a single revision”**. There is no usable Git baseline for regression attribution; this review concerns identified working-tree snapshots, not a fabricated commit diff.

## Confirmed blockers

### B1 — Pointer seeking ignores SVG letterboxing and seeks the wrong recorded sample

**Location:** `src/ui/recovery-trace.mjs:337–343, 604–608`.

The SVG uses `preserveAspectRatio="xMidYMid meet"` with a fixed 182px height, but pointer conversion assumes its entire CSS width maps linearly to the 320-unit viewBox. When the SVG is wider than 320px, the plot is centered with horizontal gutters. Clicking a visible point therefore selects a different time. Hover uses the same wrong mapping.

**Executed Chromium reproduction:** mount the real trace in a 640px-wide holder; use samples `{t,x}` at `0, .25, .5, .75, 1`, terminal time 1. Transform SVG point `(42,148)`—the first plotted sample—through `svg.getScreenCTM()` and dispatch a click at that screen coordinate.

Observed output:

```json
{"expected":0,"actual":0.25,"svgRectWidth":640,"screenX":202}
```

The visible first sample was clicked, yet `onSeek` received **0.25**, not 0. This is not interpolation or run mutation: it is wrong selection of an actual recorded sample. The integrated CSS permits widths above 320px, so this is not an unsupported component size (`styles.css:382–388, 438, 501–507`).

**Small fix direction:** transform the pointer with the inverse screen CTM, rather than dividing by the SVG element's bounding-box width. Add an interior/endpoint pointer test at a letterboxed width; the existing DOM test's click near the terminal does not expose this mapping error.

### B2 — Enabling the in-app reduced-motion option does not finish an active trace reveal

**Location:** `src/ui/recovery-trace.mjs:345–371, 684–688`; integration at `src/ui/app.mjs:686–689, 1153–1154`.

The trace checks `reducedMotion()` only when starting its reveal. Its queued RAF callback does not recheck that preference, and an already-running native CSS transition has no finish/cancel API. The app's reduced-motion change handler completes only the Anime.js presentation controller; it never finishes the trace's independent reveal.

**Executed isolated Chromium reproduction using the real module:** mount a baseline with points `(t=0,x=0)` and `(t=1,x=1)`, start its reveal, read the initial computed dash offset to establish the transition's initial style, wait one RAF and 40ms, change the supplied reduced-motion predicate to true, and call `setTime(.5)`. After another 70ms, read the dash offset again.

Observed output:

```json
{"initial":"276.478px","afterReduce":"142.43px","later":"50.3623px","reduced":true}
```

The path continued moving after reduction instead of snapping to its final state. This was a component-level reveal reproduction with an explicit initial computed-style flush, not a claim that every unflushed initial mount visibly animates.

**Scope:** the OS reduced-motion CSS override can shorten CSS transitions (`styles.css:328–329`); the **manual checkbox** does not activate that media query. Do not describe this finding as proof of continuous scene rendering or indefinite RAF activity.

**Small fix direction:** give the trace a presentation-finish operation that cancels its pending RAF, removes transitions/dashes, and exposes the full recorded path; invoke it on manual reduction and hiding. Recheck hidden/reduced state in the reveal RAF. Preserve static path/grid/event nodes when finishing.

### B3 — Event/sample-step interruption pauses replay but leaves the transport labeled “Pause”

**Location:** `src/ui/app.mjs:400–405, 415–426, 1036–1051, 1117–1118`; `src/ui/state.mjs:57–67`.

`setEvent` and the sample-step handlers pause via `selectTime`/`stepTime`, but do not call `stopPlayback` or otherwise synchronize the Play button. `updateAll` does not update its label. The clock stops while the visible label and accessible name still advertise “Pause”.

**Executed source-bound reproduction:** evaluated the exact snapshot-2 `startPlayback`, `setEvent`, `updateAll`, and `cancelMotion` functions in Node VM, with the real `state.mjs` functions and stubbed DOM/evidence rendering. Started playback, then selected a recorded event at 0.5s.

```json
{
  "before":{"playing":true,"label":"Pause","aria":"Pause playback"},
  "after":{"playing":false,"time":0.5,"label":"Pause","aria":"Pause playback"}
}
```

**Integrated manual reproducer:** restart, press Play, then click a timeline/event-list event or a sample-step control before the episode ends. The next transport click starts playback even though the control says it will pause it. The source-bound test confirms the control-state path; it was not a full-app browser run.

**Small fix direction:** synchronize transport state whenever explicit seeking/stepping pauses playback, preferably through the existing stop operation or a common transport-label update. Chart `setTime` already calls `stopPlayback`; do not regress that path.

## Contracts checked / no blocker found

- **Scientific immutability versus seeking:** `selectTime` returns a new replay-state object while retaining the run references; drafting clones config. Trace geometry sorts derived arrays rather than the source samples. The isolated SVG probe used a recursively frozen run and confirmed unchanged JSON for config, samples, events, and ID after seeking, pointer activity, and repeated same-run `setRuns`. Replay time intentionally changes during seeking and must not be included in a scientific-immutability equality check.
- **Static-node persistence:** repeated same-run `setRuns`, `setTime`, and hover retain static SVG nodes. Both the existing DOM regression and the isolated frozen-run probe confirmed this. Run IDs are treated as immutable identities; no mutable-same-ID replacement contract was assumed.
- **Case disposal:** `clearRunView` destroys the trace before removing its section (`app.mjs:189–203`). `destroy` cancels its RAF and removes root listeners (`recovery-trace.mjs:690–703`). A destroyed root no longer responded to keyboard seeking in the isolated probe. Run replacement disposes/replaces Three.js trace geometry (`app.mjs:819–828`); fixed robot caches retain a bounded prior run while waiting, not demonstrated unbounded accumulation.
- **Camera completion:** the controller completes active motion before applying another camera choice. The installed Anime.js `complete()` seeks to duration before cancellation (`node_modules/animejs/dist/modules/timer/timer.js:463–464`), supporting final target values instead of freezing a midpoint. No remaining camera endpoint defect was confirmed. This is source evidence, not a successful fresh camera-matrix browser assertion.
- **RAF interpretation:** Anime.js has its own engine RAF and the tactile animation lasts 170ms. The historical report's raw callback counts (paused 8, hidden 4) do not establish eight/four scene renders or an unbounded loop. Keep presentation-engine, replay-clock, and actual renderer draw counters separate. The historical chart-immutability failure compared a snapshot containing intentional replay time; it is not evidence of scientific mutation.

## Nonblocking suggestions

1. **Strengthen camera tests:** assert final camera mix/projection/position, including reversal and reduction, rather than only `aria-pressed` (`tests/motion_checks.py:242–267`). Keep run data and replay time unchanged for presentation-only actions.
2. **Clear hover preview when the run set changes:** `setRuns` replaces geometry without clearing `previewPoint` (`recovery-trace.mjs:666–679`). A prior-run preview can remain until another pointer event. This is stale presentation, not scientific mutation; not elevated without an integrated interaction reproduction.
3. **Defensive destroyed guard:** a separately retained, detached event-marker node can still invoke its closure after destroy because `seekNearestAtTime` does not check `destroyed` (`recovery-trace.mjs:518–525, 611–618`). The isolated probe reproduced this only by retaining and dispatching on a detached node. Normal removed DOM is unreachable and collectible, so this is hardening, not a demonstrated user-visible leak/blocker.

## Executed checks and limits

- `node --test tests/ui-state.test.mjs tests/ui-recovery-trace.test.mjs`: **17 passed, 0 failed**, exit 0.
- `py -3.12 tests/trace_dom_checks.py`: exit 0; reported `staticPersistence: true`, `sortedKeyboardSeek: true`, `clickSeek: true`, `touchAction: pan-y`.
- Two focused real-Chromium SVG probes reproduced B1/B2 and checked frozen-run immutability, same-run static-node persistence, and root listener removal.
- One exact-function Node VM probe reproduced B3 against app snapshot 2.
- An attempted instrumented full-app browser probe failed because its diagnostic hook was not included in the in-memory bundle (`__review` was undefined). Its corrected execution was **not run** after an approval timeout and was not retried. No successful full-app camera/visibility/natural-end result is claimed from that attempt.
- No broad test campaign, release rebuild, initial-commit comparison, or production fix was performed. In-memory review assets/server were diagnostic only, not a replacement release artifact. The parent must rerun acceptance after fixes against its final source/build identity.
