# Interface implementation — the recovery folio

This is an as-built source record for `index.html` and `src/ui/*`, including the integrated `recovery-trace.mjs`, keyed `presentation-motion.mjs` adapter, and later visual overrides in `src/ui/styles.css`; it is not final rebuilt-bundle UI-QA evidence. The chart is mounted in `app.mjs`, not awaiting a UI owner. Current integrated motion/browser/accessibility and demo results are recorded in VISUAL_QA.md and reports/redesign-release-readiness.md; the ZIP has separate archive-specific receipts. The interface is a local replay and evidence viewer for the declared model; it is not robot-control software, a safety case, or hardware validation.

## Composition and reading order

The document is arranged as one technical folio rather than a landing page:

1. **Masterbar:** FALLLINE / Biped recovery lab, a persistent “Local simulation · not hardware validation” notice, Model details, and Export.
2. **Case band:** a real local case selector, case-specific description, run identity, and model version. The presets are challenge (+23.2 N·s), gentle (+10.5 N·s), negative (−23.2 N·s), and zero impulse. Each selection submits a fresh local solve; these are not stored result recordings.
3. **Workbench:** a procedural specimen canvas beside the evidence margin. The margin contains the reported status and event-derived sentence, capture/motor/friction/reach values, a recorded CoM trace, named mechanism choices, a parameter-edit leaf, and finite gear/latency repair actions.
4. **Time gutter and transport:** A/B event lanes and a shared time needle, event list and navigation, time range and numeric timestamp, play/pause, start, sample stepping, playback speed, and presentation-motion reduction.
5. **Run data:** an actual-sample table, model/search/certificate provenance, and declared-boundary text.
6. **Model details:** Model opens a fixed right-side `role="dialog"` with `aria-modal="true"`. Opening inerts the background and locks document scrolling. Escape closes it; focus moves to Close, is trapped while open, and returns to Model. This is modal behavior, not a nonmodal drawer.

The specimen is original procedural geometry assembled from primitive meshes. The Three.js view is captioned “Sagittal dynamics · 3D explanatory view”; the fallback caption identifies the generated 2D view. The scene-coordinate label is positioned at `top: 52px`, below the A/B/time chrome. On wide screens the folio specimen row uses `minmax(0, max-content)` so the evidence margin spanning the specimen, time gutter, and transport does not inflate the gap above replay controls. These source CSS corrections have limited injected-CSS browser evidence; they are not final built-asset acceptance. The interface does not claim a complete articulated robot or full 3D mechanics.

## Reference provenance and original adaptation

The design research examined the public MotionSites **Honey Bee** and **Shelf Hero / Vasari VHS** references and Motion Primitives’ **Image Comparison** and **Disclosure** examples. The applicable ideas were abstracted rather than copied:

- Keep a procedural specimen connected to the experiment’s state instead of treating it as decorative media.
- Let an explicit selection expose adjacent explanatory detail.
- Keep comparison views tied to one shared time value; use native A/B controls instead of a draggable image wipe.
- Use explicit disclosure controls for parameter and model detail.

The delivered composition, palette, text, geometry, and animation code are project-authored. No reference image, video, prompt collection, brand identity, or reference component source is part of the public assets or runtime dependencies. `package.json` lists Three.js and Anime.js as the UI runtime libraries; it does not include MotionSites or Motion Primitives. `public/` contains only the four font binaries and their two license notices. The implementation uses its own procedural Three.js rig, native HTML controls, and small Anime.js transitions. The research record notes that reference source and still previews were inspected, but the Honey Bee video did not play successfully; no claim is made that its full motion was observed or reproduced.

Public reference records: [Honey Bee](https://motionsites.ai/?prompt=honey-bee), [Shelf Hero / Vasari VHS](https://motionsites.ai/?prompt=vasari-vhs-hero), [Image Comparison](https://motion-primitives.com/docs/image-comparison), and [Disclosure](https://motion-primitives.com/docs/disclosure). These are provenance links, not runtime requirements.

## Typography and font licensing

Fonts are self-hosted as static TTF assets and loaded with `font-display: swap` from `src/ui/styles.css`:

| Family / role | Exact files | Face weights in CSS | License |
|---|---|---|---|
| Barlow — interface, headings, explanatory text | `public/fonts/Barlow-Regular.ttf`, `Barlow-Medium.ttf`, `Barlow-SemiBold.ttf` | 400, 500, 600 | SIL Open Font License 1.1; notice at `public/fonts/Barlow-OFL.txt` |
| IBM Plex Mono — timestamps, numeric values, aligned data | `public/fonts/IBMPlexMono-Regular.ttf` | 400 | SIL Open Font License 1.1; “Plex” is a Reserved Font Name; notice at `public/fonts/IBM-Plex-Mono-OFL.txt` |

Keep the supplied notices with redistributed fonts. The files are referenced locally; there is no Google Fonts or other runtime font service. CSS fallbacks are `Arial Narrow`, Arial, sans-serif for Barlow and `ui-monospace`, monospace for IBM Plex Mono.

The effective v2 type settings include a 21 px wordmark, wide-screen case heading clamped from 40 to 64 px, 21 px section headings, causal text clamped from 24 to 31 px, 16 px root body text, 14 px buttons, small uppercase metadata, and IBM Plex Mono numeric values. On screens up to 390 px the wordmark becomes 18 px and the case heading clamps from 38 to 58 px. These are current CSS values, not the separate design-research targets.

## Visual tokens and surfaces

The later instrument-treatment declarations override the earlier palette. Effective v2 custom properties include:

| Token | Value | Current use |
|---|---|---|
| `--paper` / `--paper-deep` | `#ece9df` / `#e1e0d5` | warm mineral page and case-control surface |
| `--plate` / `--plate-warm` | `#f8f7f1` / `#f2f0e8` | light panels and hover surface |
| `--ink` / `--muted` / `--quiet` | `#13252b` / `#586762` / `#7a847b` | primary, secondary, and tertiary text |
| `--hairline` / `--hairline-strong` | `#c7cbc0` / `#9ca9a0` | rules and structural boundaries |
| `--boundary` | `#718078` | control borders |
| `--stage` / `--stage-raised` | `#111c22` / `#1a2a30` | dark specimen and time gutter |
| `--stage-ink` / `--stage-muted` | `#edf2e8` / `#a8b8ae` | text on dark surfaces |
| `--acid` / `--acid-soft` | `#d4ff6e` / `#e9f6bf` | active state, grid, selected rows |
| `--trial` / `--trial-light` | `#2d8784` / `#d5e9e3` | trial identity and trial wash |
| `--limit` / `--limit-light` | `#b54d3d` / `#f0dcd4` | reported limit and stale/error states |
| `--model` | `#5c756e` | neutral model marks |
| `--focus` / `--radius` | `#294d54` / `2px` | visible focus outline and compact corners |
| `--shadow` / `--serif-space` | `rgba(19, 37, 43, .14)` / `-.018em` | panel shadow and heading tracking |

Rules and spacing are mostly direct CSS values rather than a complete spacing-token system. The effective stage is dark, overlaid with an acid grid; the surrounding paper is warm mineral beige. Trial identity is teal, acid marks selection, and muted red is reserved for reported limits or stale/error emphasis.

## Motion implementation and state mapping

The UI uses Three.js 0.187.0 for specimen rendering and Anime.js 4.5.0 for short presentation transitions. Physics is never advanced from render frames: the worker produces a run, replay state selects a time, and scene/evidence rendering samples that run. Scrubbing, sample stepping, and event selection update the displayed time directly; they do not ease the robot toward it. The keyed `presentation-motion.mjs` adapter interrupts prior animations and skips motion when the document is hidden or reduced motion is active.

| User/state change | Current response |
|---|---|
| Initial real case result | Paused at the first matching reported limit/no-certificate/invalid event where one exists; otherwise at time zero. `revealRunEntry()` reveals the specimen header, stage, evidence margin, and transport with opacity plus 8 px translation, 300 ms duration, and 38 ms stagger. No autoplay. |
| Play | A requestAnimationFrame loop advances shared replay time at the selected 0.25×, 0.5×, or 1× rate and stops at the later A/B end. Paused scene rendering is scheduled on demand; bounded presentation transitions can also request frames. |
| Comparison becomes valid | A 320 ms `outCubic` screen-space mask reveals the second plate; reduced motion applies the end state directly. |
| Open intervention leaf | The in-flow panel reveals height/opacity over 220 ms with `outCubic`; close currently hides it directly. |
| Select a mechanism | The selection state and evidence row update; torque selection shifts the baseline torso panel by 0.025 scene units over 360 ms, and returning to another mechanism animates it back over 240 ms. This is not a local joint cutaway. |
| Choose Side / Inspect | Explicit user selection animates the explanatory camera for up to 400 ms; it does not alter run state. |
| Button press | Pointer and keyboard activation can use a short Anime.js scale settle; CSS supplies an approximately 1 px pressed offset. No ambient animation loop is used. |
| Recorded CoM chart | Native SVG paths use actual A/B samples. Shared replay updates its cursor without a seek callback; explicit pointer/keyboard/marker seeking selects an actual sample. Hover is preview-only. A run-identity change can reveal paths over 360 ms; the effective reduced-motion callback suppresses starting that reveal. |

There are no intentional continuously decorative/idle motion loops. Scene draws are requested for state changes, explicit playback, and presentation updates. A paused replay is not a guarantee of zero global requestAnimationFrame callbacks: tactile and other presentation work share that scheduler. Hidden-tab suspension/resume, wall-clock reset and cancellation of all presentation work remain final built-bundle acceptance gates; the inspected integrated report still contains paused/hidden RAF failures.

The system `prefers-reduced-motion` setting and the in-app “Reduce presentation motion” checkbox combine with OR semantics through `effectiveReducedMotion`. System changes are observed while the page is open. CSS suppresses CSS transitions/animations and the keyed Anime.js adapter completes interrupted presentation animations at their final state. A queued disclosure rechecks both visibility and the motion preference before animating. The trace receives the same effective callback, but its path reveal is separate from the Anime.js adapter; live cancellation must be checked in the final bundle rather than inferred from that wiring. Requested analytical replay and stepping remain available. The earlier disclosure regression and its correction are historical harness evidence, not final integrated acceptance.

## Controls, replay identity, and exports

Stable controls include `#case-select`, `#model-details`, `#export-menu-button`, `#view-side`, `#view-inspect`, `#run-trial`, `#repair-gear`, `#repair-latency`, `#time`, `#time-input`, `#previous-event`, `#next-event`, `#play`, `#restart`, `#step-back`, `#step-forward`, and `#reduce-motion`. Gear ratio, latency, and signed impulse each have native range and numeric inputs. Current ranges are respectively 1–48 by 1, 0–1 s by 0.005 s, and −100–100 N·s by 0.1 N·s. A valid edit marks the previous result stale; Run trial submits the edited configuration, and Discard restores the baseline configuration. Repair buttons submit the declared finite gear/latency search and display a candidate only if the worker returns an actual verified run.

`ui.replay.currentTime` is the shared absolute time for A and B. The time range, numeric timestamp, event buttons, event navigation, and sample-row activation seek this state; the scene and evidence values sample the selected run at that same time. Rendering does not integrate physics or interpolate a new trajectory. The timeline event marks are point events with enlarged button hit areas; they are not duration intervals. The event list and sample table currently describe the baseline run only. The table remains baseline data during a trial comparison, although the evidence ledger shows paired A/B values.

`updateTrace()` mounts `createRecoveryTrace` on `#trace-svg` with `onSeek: setTime` and `reducedMotion: effectiveReducedMotion`, then supplies the actual baseline/trial payloads with `setRuns`. `updateTimeControls()` forwards shared replay time through `setTime`, without feeding a seek back into replay. `clearRunView()` destroys the component before removing its section on case reset. The trace's paths stop at recorded ends; a shared cursor beyond an ended run does not extend its data. See [TRACE_COMPONENT.md](TRACE_COMPONENT.md). Chart seeking intentionally changes replay time, while run ID, configuration, samples and events must remain unchanged; hover must change neither.

### Metric-to-unit mapping

The model source defines `frictionMargin` as `μ - |x - CoP| / height`; it is dimensionless, not a force in newtons. The current UI labels it “μ margin” in the evidence ledger and “friction margin (dimensionless)” in the sample table. A negative margin indicates violation of that declared guard. The other displayed quantities are `captureMargin` (m), `reachMargin` (m), and equivalent motor demand/availability (N·m). Do not reinterpret the friction margin as friction force or utilization.

JSON export serializes the selected run payload. CSV export contains both `recordType=event` and `recordType=sample` rows plus repeated run metadata; therefore total CSV data rows can exceed the sample count. `window.__fallline.getState()` exposes cloned baseline/trial payloads and the repair-search envelope separately, plus shared time, playing/dirty flags, and render mode for diagnostics; `trial` is the displayed run, while `repair` carries search metadata. Callers should select fields rather than dump whole runs unnecessarily.

## Responsive behavior, fallback, and accessibility

The effective CSS breakpoints are 1100, 860, 620, and 390 px. At 1101 px and wider the folio uses a two-column specimen/evidence layout; at 1100 px it changes to a two-column flow, and at 860 px and below the workbench stacks. At 620 px and below the page compacts further. The stage is 360–420 px on wide screens, 430–540 px at the intermediate layout, and 290–410 px on narrow screens. When a trial exists, the native A/B radio group is available at every width; desktop shows registered plates side by side while narrower layouts select the visible specimen and export target. Menu labels identify the A or B export. The sample table has its own horizontal scrolling region; document scrolling remains available.

The application has a generated 2D canvas renderer for an explicit `?renderer=2d` mode or WebGL setup/context-loss failure, and a visible fallback notice. WebGL2 is preflighted before construction of the Three.js renderer. On runtime context loss, a replacement canvas acquires a real 2D context while preserving the recorded run. The knee and ankle mesh references are distinct from coordinate tuples. The acceptance harness exercises forced 2D, unavailable-WebGL startup, and actual driver context loss where the extension exists; it checks non-background generated pixels rather than treating a visible canvas as proof of drawing.

Accessibility provisions in the markup include a skip link, labeled native select/range/number/radio controls, fieldsets/legends, semantic table headers and caption, visible focus, a polite live announcement region, replay `aria-valuetext`, named mechanism alternatives to the canvas, and disclosure relationships. Sample rows use one tab stop with Arrow Up/Down, Home/End, and Enter/Space seeking. The Model dialog moves focus to Close, traps focus, closes on Escape, and returns focus to its trigger. There are no global keyboard shortcuts. Most primary controls are at least 44 px high, but timeline event hit areas are 30 px high and export menu items are 40 px high; this is not complete 44×44 px touch-target compliance. Assistive-technology and real-device testing are not documented as passed. The canvas uses `touch-action: pan-y` to preserve page scrolling.

## Model boundaries and observed implementation gaps

- The model is a sagittal reduced-order CoM/support trace with an equivalent actuator channel. The 3D scene is explanatory. It does not depict full 3D dynamics, coupled multibody contact, a physical fall, thermal loading, or hardware safety. Missing channels remain unavailable; model certificate/status copy is limited to the declared model.
- The specimen label says “Pose: schematic reconstruction”. The renderer constructs explanatory link segments from the recorded root/feet and declared leg length; `app.mjs` does not call the separate mechanics IK solver. This is not joint-level dynamic validation.
- Mechanism selection is a presentation highlight, not a data-driven joint/contact/reach cutaway. The evidence bars and CoM trace are simplified views of reported values, not proof of causal attribution.
- The radio handler, renderers and export use `ui.replay.activeView`; the selector is available at tablet and desktop widths as well as on phones. A downloaded trial JSON is checked against the exact B run ID. Model provenance identifies its A/B source explicitly and no longer overwrites a trial certificate with the baseline certificate.
- Shared-time playback, resume-at-end and the final label all use the later A/B terminal time. The acceptance harness seeks past the baseline stop, resumes without resetting, and checks the later comparison end. Sampling an ended run holds its final reported state; it does not generate a physical continuation.
- Invalid numeric input cancels playback, sets the replay `dirty` flag, displays a specific stale/invalid message, and disables trial submission. The real-browser invalid-draft scenario confirms that the previous trial is not replaced by an apparent success.
- The diagnostics now expose the repair-search envelope separately from the selected trial run (`repair` versus `trial`); the export remains the typed event/sample format described above. The browser harness was adjusted to inspect the separate repair metadata and count only `recordType=sample` rows.
- The build copies Three.js and Anime.js license files to `dist/licenses/three.txt` and `dist/licenses/animejs.txt`, and preserves the project license and third-party notices. The `THIRD_PARTY_NOTICES.md` file records those package versions and the font/reference-media boundaries.

The core remains `fallline-rom-1.0.1`; the separate articulated diagnostic is `1.0.3`. [The foot/contact fix report](../reports/mechanics-foot-identity-fix.md) records the exact reproducer, 22/22 focused tests and 91/91 full-suite tests for that scoped correction. The correction conditions branch continuity on the resolved foot matching the source's grounded stance contact; it supplies no persistent limb IDs and cannot distinguish distinct feet coincident at that point. It does not change the core or its certificate. These reported numerical/mechanics results are not integrated UI acceptance.

Evidence must retain its snapshot boundary. Older browser/performance reports and the screenshot-reproduced scene-label/replay-gap fixes using injected source CSS are historical, not final built-asset acceptance. The inspected `reports/local-integrated-motion-green/report.json` records `status: fail`, 37/40 passing assertions and 3 failures in Chromium: paused RAF, hidden RAF and a chart immutability assertion that also compared intentionally changed replay time. That historical harness defect and the production lifecycle issues were corrected without requiring seeks to preserve time. Current rebuilt results are 174/174 motion, 128 browser assertions per engine, and 11 layout checks per engine; see [VISUAL_QA.md](VISUAL_QA.md). ZIP-specific acceptance is separate. The original [review notes](../reports/review-interface-notes.md) are historical findings, not the current verification verdict.

## Source files

Implementation: `index.html`, `src/ui/app.mjs`, `src/ui/state.mjs`, `src/ui/export.mjs`, `src/ui/recovery-trace.mjs`, `src/ui/presentation-motion.mjs`, and `src/ui/styles.css`. Product/model boundaries: `docs/CONTRACT.md`. Font and runtime attribution: `public/fonts/*` and `THIRD_PARTY_NOTICES.md`. Reference provenance: the public links above and the design research underlying those references.