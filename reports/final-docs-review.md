# Final documentation review

## Scope

Updated only:

- `docs/INTERFACE.md`
- `docs/PORTFOLIO.md`
- `reports/final-docs-review.md`

The review read `index.html`, the full `src/ui/styles.css` including its later instrument-treatment overrides, the inspected `src/ui/app.mjs` snapshot, `presentation-motion.mjs`, `recovery-trace.mjs`, `docs/MOTION_REFERENCES_V2.md`, `docs/MODEL.md`, `docs/CONTRACT.md`, and the numerical/interface review reports. No source, test, build, packaging, README, handoff, demo, release, or skill file was changed. No commit was made.

## Changes made

- Replaced the old light-scene description with the effective warm mineral paper, dark calibrated stage, acid-green grid/selection, teal trial, and red reported-limit treatment from the later CSS overrides.
- Replaced the nonmodal-drawer description with the actual modal dialog markup and source behavior: `aria-modal`, inert background, scroll lock, Escape, focus containment, and focus return.
- Added the parent-reported CSS fixes to the as-built description: `.stage-coordinate-top` at `top: 52px` clears the scene time readout, and folio row 3 uses `minmax(0, max-content)` to prevent the spanning evidence margin from enlarging the gap above replay controls.
- Updated composition and responsive rules to the current folio/grid/flow layout and effective 1100, 860, 620, and 390 px breakpoints. Recorded that A/B selection is available at every width after a trial.
- Documented source-backed motion, including the 300 ms staggered run-entry reveal, 320 ms comparison mask, 220 ms intervention opening, bounded 400 ms camera mix, keyed interruption, reduced-motion handling, and the direct-close behavior in the inspected snapshot.
- Corrected touch-target language: primary controls use the effective 44 px sizing, while timeline event hit areas and export menu items remain below that target. No complete touch-target or assistive-technology conformance claim is made.
- Preserved the schematic-scene, reduced-order, sampled-record, and independent-articulated-screen boundaries. The numerical core remains `fallline-rom-1.0.1`; the articulated screen is explicitly `1.0.2`.
- Kept `recovery-trace.mjs` as a source-module boundary rather than calling it live. The inspected `app.mjs` snapshot currently builds its own inline trace, and the older bundle manifest does not prove integration.
- Repaired portfolio bullets using observed counts: 210 matched cases, 630 policy rows, 6 edge rows, finite repair counts of 6 gear and 3 latency candidates, 2,272 separate-study labels, and parent-reported 86/86 plus 17/17 numerical/mechanics checks. Removed unsupported performance, novelty, hardware, safety, and percent-gain framing.
- Marked browser reports from older bundles/source snapshots as historical and reserved final integrated UI-QA claims for the parent.

## Evidence boundaries used

`reports/model-verification.json` records 17 model checks and the corrected articulated version. The parent supplied the current `npm test` result of 86/86 and `node scripts/verify_numerics.mjs` result of 17/17. These are numerical/mechanics evidence only. They do not certify the rebuilt browser bundle, final motion integration, accessibility/device behavior, performance, or hardware.

The campaign audit supports 210 matched cases, 630 retained policy rows, and 6 separate edge rows. The finite repair records support gear success after 6 evaluated candidates and latency success after 3. These counts are presented as model/evaluator observations, not physical outcomes or gains.

The saved browser report and the performance review identify older bundles or earlier source snapshots. They were used to preserve uncertainty and historical context, not as current UI pass results.

The parent reports screenshot-reproduced RED-to-GREEN layout checks using injected source CSS in `tests/visual_layout_checks.py`: the scene-label overlap regression is green in Chromium, Firefox, and WebKit; the replay-control gap check is green so far in Chromium only. These checks do not verify rebuilt `dist` assets and are not final integrated acceptance.

## Unresolved source ambiguities and follow-up

1. `src/ui/app.mjs` was still under motion-owner finalization during this pass. Its source behavior is documented as an inspected interim snapshot, not a final integrated contract.
2. `src/ui/recovery-trace.mjs` is not wired into the inspected app; `app.mjs` has an inline trace implementation. The owner should either integrate one path and rebuild or keep the module explicitly standalone.
3. The existing `dist` bundle and browser artifacts are older than the reviewed source and the new CSS fixes. A rebuilt bundle and parent-owned browser matrix are still needed before UI behavior, motion, fallback, or accessibility can be called final.
4. The source snapshot rebuilds evidence SVGs and traces during playback and recomputes scene bounds on draw. The performance review calls this a source-level concern; no FPS or portable performance claim is made.
5. WebGL context loss falls back one-way in the inspected source, with restoration/resource teardown left unresolved. The fallback remains a presentation path over the same sampled run.
6. Touch-target sizing is intentionally documented as incomplete because timeline event hit boxes and export menu items are below 44 px. A future UI pass may change these dimensions.

These are documentation boundaries, not new implementation findings. Parent-owned final QA and release documents should insert any rebuilt-browser results without retroactively converting the historical reports into current evidence.
