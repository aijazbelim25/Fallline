# Interface review notes

Scope: documentation-only audit of the delivered `index.html` and `src/ui/*`. No UI, tests, build files, or configuration were changed by this review. The first saved browser run is a failed snapshot; on a later source reread, several corrections were already present, but no passing browser rerun is available. Findings below distinguish those source corrections from runtime verification and remaining gaps.

## Findings

### 1. First-run scene exception; source correction present, runtime retest pending

The source version behind the first browser report stored `knee` as a coordinate array and later called `part.knee.position.set(...)`, which threw before either renderer drew. On reread, `createRobot()` retains the knee sphere as `kneeJoint` and stores that mesh in `part.knee`; the source-level mismatch is corrected.

The stored first-run report records repeated uncaught scene errors in all three engines (`Cannot read properties of undefined (reading 'set')` in Chromium, equivalent Firefox/WebKit errors). Both explicit 2D and injected-WebGL-failure checks report zero non-background canvas pixels. The current source also preflights WebGL2 and selects a 2D context on failure. Neither that path nor the knee-mesh correction is established as working at runtime until a fresh browser run passes.

Evidence: current `src/ui/app.mjs` around `createRobot()` lines 668–676, `updateRobot()` lines 701–710, and `drawScene()` lines 785–813; `reports/browser/report.json` fallback and console assertions refer to the earlier source snapshot.

### 2. A/B state mapping corrected; 768–999 px selector remains hidden

The first source snapshot wrote `ui.replay.activeView` from the radio handler but read `ui.activeView` in the two render paths. On reread, both render paths now use `ui.replay.activeView`, matching the handler and export selection. A separate CSS gap remains: `.comparison-views` is `display:none` by default and only becomes flex at 767 px and below, leaving the A/B selector invisible at 768–999 px even though JavaScript removes its `hidden` attribute. Corrected single-view rendering still awaits browser verification.

Evidence: `src/ui/app.mjs` lines 807–819 and 973–979; `src/ui/styles.css` lines 114–118 and 291; `index.html` lines 64–68.

### 3. Narrow-screen primary target is under the stated 44 px minimum

The saved browser report finds the Play button at 39.75 px wide (44 px tall) at both 390×844 and 320×568 in Chromium, Firefox, and WebKit. CSS also reduces `.button-small` to 34 px, event navigation buttons to 36 px, and event-list buttons to 34 px; timeline event hit boxes are 28 px tall. These are below the 44×44 touch-target goal in the research plan. The report did pass its no-document-horizontal-overflow and visible-input-label checks at its six viewport sizes; that does not establish broader touch or assistive-technology conformance.

Evidence: `src/ui/styles.css` around lines 77–82, 194–205, 213–215, 318–325; `reports/browser/report.json` responsive assertions.

### 4. Invalid-draft `dirty` flag corrected in source; browser retest pending

The first source snapshot set `aria-invalid`, disabled Run trial, and showed the stale banner without updating the replay dirty flag; the saved report records `dirty: false` after invalid input. On reread, the invalid branch now cancels motion/playback, sets `ui.replay.dirty = true`, keeps submission disabled, and shows an invalid-draft message. This correction has not yet been browser-verified.

Evidence: current `src/ui/app.mjs` around lines 244–258; `reports/browser/report.json` invalid-draft assertions refer to the earlier source snapshot.

### 5. A/B terminal-time behavior is inconsistent when the trial is longer

Playback end is calculated from the later of the two run ends, but `startPlayback()` resets to zero when time is at or beyond the baseline end, and the final status text also reports the baseline end. If the trial lasts longer than the baseline, resuming after the baseline's end can restart at zero, and the final “Ended at” text can identify the wrong end time.

Evidence: `src/ui/app.mjs` around lines 852–878.

### 6. Repair diagnostics and CSV parser assertions updated after the first run

The first saved browser report marks finite-repair assertions as failed because diagnostic trial data does not expose `found`, `kind`, or `changed` fields (those belong to the repair-result envelope); separate checks do find returned run samples and a single changed design field. The current source now exposes `repair` separately from `trial`, and the current browser-harness snapshotter reads that envelope. The old report therefore does not establish the result of the updated diagnostic contract or a successful repair search; rerun is required.

The first report compared total CSV records with sample count. `runToCsv()` intentionally writes event and sample rows using `recordType`; its saved example has 253 sample records and 5 event records, hence 258 data rows. The current harness filters `recordType=sample` for sample-count checks; the typed export is legitimate and should not be changed to satisfy the old count assertion.

Evidence: `src/ui/export.mjs` lines 23–35; `src/ui/app.mjs` lines 277–300; `reports/browser/report.json` repair and CSV assertions.

## Existing browser-run snapshot

`reports/browser/report.json` is a saved first-run snapshot with overall status `fail`; Chromium, Firefox, and WebKit each have status `fail` and 10 listed failed assertions. The parent reports that the first browser run failed the same ten checks per engine. Some of the source-level causes have since been corrected, but the report also includes the narrow Play target and does not carry a source revision. It records passing real worker startup/case generation, several replay operations, JSON export, local font/worker requests, and no external runtime requests. Do not treat this report as a passing post-fix run; no new browser pass has been supplied.

The parent reported current `npm test` at 68/68 and a successful build. Those were supplied as task context and were not rerun during this documentation-only task. No browser tests were run by this documentation pass.

## Metric mapping verified on source reread

`src/core/model.mjs` defines `frictionMargin = config.friction - abs(x - cop) / config.height`, so the value is dimensionless. The current table header says “friction margin (dimensionless)” and the ledger says “μ margin”; this corrects the earlier “N” labels. The report snapshot predates this correction. Other source changes seen on reread: the knee-joint mesh is retained, WebGL2 is preflighted before renderer construction, A/B rendering uses `ui.replay.activeView`, invalid drafts set `dirty`, and `getState()` returns repair metadata separately. These are code observations only, not browser acceptance results.