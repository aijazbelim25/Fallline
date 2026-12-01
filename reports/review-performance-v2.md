# FALLLINE rendering / motion performance review v2

## Scope and reviewed snapshot

- Reviewed source only; no production code was changed. The only intended write from this review is this report.
- Source snapshot: `src/ui/app.mjs` SHA-256 `7a5a7fe6d3d3b364a287cfed0557988a7a9ef69160220bc5b5349641fdc7ee75`, mtime `2026-12-01 19:18:17 +0530`; `src/ui/presentation-motion.mjs` `6dfaf8741ab962b66f9730eab1d34336adaa693d7a25c9540ff49a3f4d7fca6d`; `src/ui/recovery-trace.mjs` `2ac2de933749196fa889ca222ea2226df76379c164b4c8fdb6a98194aa509d8e`, mtime `19:17:04 +0530`; `src/ui/styles.css` `e8486ac3d64ec84022c7c96ee6c8d2c35cff8a1298e9fc0ef26451df72417c16`.
- Built/live snapshot is older: `dist/assets/app.js` SHA-256 `01d3254faca22feb961b498be4088e72a784e771d73e2aa7b5069632a3a1c06b`, mtime `18:37:54 +0530`; `dist/assets/app.css` `e11c105a3de67a2d6e5675756bc97e34869562562e00259ac764c2a1b9b97516`; `dist/index.html` `c3424f5620c81115653c880e24d14f3a0e81d57e25b2fdd335a6d8353d0a688b`. `dist/build-manifest.json` does not list `presentation-motion.mjs` or `recovery-trace.mjs`.
- The parent server at `http://127.0.0.1:4168` served `/assets/app.js`; a bounded browser check loaded a real worker run with 253 samples, guard endpoint at 1.257 s, and WebGL mode. Because source and bundle differ, findings explicitly marked “source-only/provisional” must be rechecked after a rebuild.

## Prioritized findings

### P1 — Playback RAF performs full evidence/chart rebuild work every frame

**Evidence:** `src/ui/app.mjs:1025-1036` calls `updateEvidence()` on every playback frame. `updateEvidence()` at `486-527` scans all baseline/trial samples via `metricExtent()` (`482-484`) for each ledger row, rewrites each budget SVG with `innerHTML` (`519-525`), and calls `updateTrace()` (`527`). `updateTrace()` at `529-557` recomputes min/max, walks every sample to build path strings, and replaces the complete `trace-svg` contents through `innerHTML` (`557`) even when only the cursor time changed.

**Why it matters:** Replay work scales with recorded sample count and causes repeated layout/DOM/SVG parsing on the hot path. It also rebuilds static path geometry and budget extents that do not depend on the cursor. This is the concrete violation of the “no SVG chart rebuild every cursor update” requirement.

**Reproduction:** Load the live page, wait for the real run, press Play, and observe that each `playFrame()` calls `updateEvidence()`. A bounded MutationObserver probe during a short playback segment observed a `trace-svg` subtree replacement and repeated evidence mutations; this was qualitative only, not a frame-rate measurement.

**Action:** Cache run-derived extents and trace paths keyed by baseline/trial run identity (and chart size/domain). During replay update only the cursor/marker and text that actually changed. Move budget SVG construction and path construction to run/trial changes, not `playFrame()`.

### P1 — Hidden-tab playback keeps an idle RAF chain alive

**Evidence:** `playFrame()` (`src/ui/app.mjs:1025-1036`) handles `document.hidden` by immediately scheduling another `requestAnimationFrame(playFrame)` instead of stopping. The `visibilitychange` listener (`1118`) only resumes when visible; it does not cancel the hidden loop.

**Why it matters:** A replay left playing while the tab is backgrounded retains a perpetual callback chain (browser throttling may reduce frequency but does not remove the lifecycle bug). This conflicts with the no-idle-perpetual-RAF requirement and keeps playback state/render scheduling alive while invisible.

**Reproduction:** Start playback, background the tab for an extended interval, then return. The hidden branch continues to enqueue itself; the current implementation never calls `stopPlayback()` on the hidden transition.

**Action:** On `visibilitychange` to hidden, stop/cancel playback RAF while preserving `playing` intent in a separate flag if desired. On visible, reset `lastFrame` and resume exactly once. Do not enqueue RAFs while hidden.

### P2 — Per-frame camera fitting and dead 2D-mode Three.js work

**Evidence:** `fitCamera()` (`src/ui/app.mjs:893-911`) flattens every sample from every active run to recompute bounds. `drawScene()` (`913-942`) calls it once per frame, or twice for desktop comparison. It also calls `updateRobot()` for both robots (`923-924`) before branching to the WebGL/2D renderer. In 2D fallback, `drawFallback()` (`943-1005`) independently flattens all run samples for each panel (`952-956`).

**Why it matters:** Static run extents are traversed repeatedly during playback, and forced 2D mode still performs the Three.js IK/mesh updates that are never drawn. Desktop comparison doubles camera-bound traversal and render calls by design; the avoidable data scans add CPU cost on top.

**Action:** Cache per-run x/y bounds and camera framing keyed by run identity, viewport dimensions, and comparison mode. Branch to `drawFallback()` before `updateRobot()` when `ui.renderMode === '2d'`. Cache the fallback position range once per run pair rather than recomputing it inside every panel.

### P2 — WebGL context-loss fallback is one-way and does not own scene-resource lifecycle

**Evidence:** `setupRenderer()` installs a one-shot `webglcontextlost` listener (`src/ui/app.mjs:869-877`), calls `enableFallback()` and never listens for `webglcontextrestored`. `enableFallback()` (`814-830`) disposes only `ui.renderer`; it does not dispose the geometries/materials in the retained scene or provide a route back to WebGL. The `ResizeObserver` is created as a local variable (`880`) with no disconnect path.

**Why it matters:** A transient context loss permanently downgrades the session, while scene GPU resources remain owned by the old scene objects. The observer is not accumulating during ordinary replay, but a future remount/reinitialization path would create another observer with no teardown.

**Action:** Decide and document one recovery policy: either reinitialize the renderer on `webglcontextrestored` (with guarded cancellation and a fresh size) or explicitly remain in fallback after disposing scene resources. Retain the observer and disconnect it from a teardown routine; make setup idempotent.

### P2 (source-only/provisional) — `recovery-trace.mjs` still rebuilds geometry and the whole SVG on cursor movement

**Evidence:** The current source module’s `render()` (`src/ui/recovery-trace.mjs:355-359`) calls `buildTraceGeometry()` and `svg.replaceChildren()` on every render. `onPointerMove()` (`536-542`) calls `render()` whenever the nearest point changes; `setTime()` (`593-597`) also calls `render()` for every replay time update. `buildTraceGeometry()` maps, filters, sorts, and creates path strings for all samples (`137-214`).

**Status:** This module is not listed in the current build manifest and `app.mjs` currently uses its own inline trace path, so this finding is not asserted against the served bundle. It is a risk to address before integrating the module, not a reason to claim the live page is using it.

**Action:** Build geometry only when run identity, metric, domain, or dimensions change. Keep persistent SVG nodes for paths/events/axes and update only cursor/preview nodes during pointer/replay updates. Use a binary-search nearest-point lookup rather than rebuilding/sorting all series for each pointer event.

## Checks actually run

- `node --test tests/ui-recovery-trace.test.mjs tests/ui-state.test.mjs tests/ui-export.test.mjs`: **20 passed, 0 failed**. These are correctness/unit tests; they do not measure render cost or hidden-tab lifecycle.
- Bounded browser check against the existing parent server: **loaded successfully**, computed a real 253-sample run, showed WebGL mode, and advanced playback to approximately 0.43 s in a short foreground check. No FPS claim was made.
- A short DOM mutation probe was used only to confirm that evidence/trace DOM work occurs during playback; it was not treated as a benchmark.

## Untested limits / follow-up

- No context-loss/restoration injection was performed; no hidden-tab test was run in a real backgrounded tab. Those two lifecycle findings are source-based.
- No software-WebGL FPS or concurrent-load performance number is reported.
- Rebuild the bundle, then rerun the live checks against the rebuilt `dist/assets/app.js`; treat the source-only chart-module finding as provisional until that point.
