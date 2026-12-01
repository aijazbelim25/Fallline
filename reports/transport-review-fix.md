# Transport review fix — B3

## Outcome and ownership

Fixed the event/sample-step transport-label desynchronization identified in `reports/integrated-ui-code-review.md`, B3.

Files changed by this task only:

- `src/ui/app.mjs`
- `tests/ui-transport-regression.test.mjs` (new)
- `reports/transport-review-fix.md` (new)

An explicit event or sample-step seek now stops playback through the existing `stopPlayback()` operation, cancels its queued RAF, clears pending visibility resumption, and presents **Play** with accessible name **Play playback**. Subsequent Play/Pause continues to work.

## Root cause and narrow change

`selectTime()` and `stepTime()` return paused replay state, but do not own DOM transport labels or RAF cancellation. `setEvent()` and the two sample-step listeners used those state functions without calling the existing stop operation. `updateAll()` did not synchronize the Play button, so `playing: false` could coexist with `Pause` / `Pause playback`.

Four production edit locations:

```diff
 function setEvent(event) {
   if (!ui.replay || !event) return;
   cancelMotion();
+  stopPlayback();
   ui.selectedEventOverride = event;
```

```diff
   el('play').textContent = 'Play';
-  el('play').setAttribute('aria-label', 'Play');
+  el('play').setAttribute('aria-label', 'Play playback');
```

```diff
-  el('step-forward').addEventListener('click', () => { cancelMotion(); if (ui.replay) { ui.replay = stepTime(ui.replay, 1); updateAll(); } });
-  el('step-back').addEventListener('click', () => { cancelMotion(); if (ui.replay) { ui.replay = stepTime(ui.replay, -1); updateAll(); } });
+  el('step-forward').addEventListener('click', () => { cancelMotion(); if (ui.replay) { stopPlayback(); ui.replay = stepTime(ui.replay, 1); updateAll(); } });
+  el('step-back').addEventListener('click', () => { cancelMotion(); if (ui.replay) { stopPlayback(); ui.replay = stepTime(ui.replay, -1); updateAll(); } });
```

## RED → GREEN evidence

TDD skill loaded before investigation/writes. Production edits followed observed failures, in two behavior-sized cycles.

### Event interruption

1. Added a source-bound regression that starts playback and selects the baseline event at 0.5 s.
2. Ran `node --test tests/ui-transport-regression.test.mjs`: **0 passed, 1 failed**, exit **1**. The expected failure was exactly:

   ```text
   actual:   { playing: false, label: 'Pause', aria: 'Pause playback' }
   expected: { playing: false, label: 'Play',  aria: 'Play playback' }
   ```

3. Added `stopPlayback()` to `setEvent()` and corrected the stop operation's accessible name.
4. Reran the same command: **1 passed, 0 failed**, exit **0**.

### Sample-step interruption

1. Added regressions for both actual bound sample-step controls, starting from shared time 0.5 s during playback.
2. Ran `node --test tests/ui-transport-regression.test.mjs`: **1 passed, 2 failed**, exit **1**. Both sample-step failures had the same stale Pause/accessible-name mismatch as the event reproduction.
3. Added `stopPlayback()` inside each existing sample-step listener's replay guard.
4. Reran the same command: **3 passed, 0 failed**, exit **0**.

### Final regression coverage and checks

Expanded the new file to **12 behavioral tests** covering:

- Direct baseline/trial event selection and previous/next-event controls.
- Both sample-step controls, exact recorded sample selection, resumed Play and subsequent Pause.
- Existing chart/time seek synchronization.
- Play/Pause, natural completion at the later trial terminal, one queued playback RAF, and one direct scene draw per playback frame.
- Hidden-document suspension/resumption without hidden-time catch-up; explicit hidden seek clearing pending resumption.
- Manual and OS reduced-motion changes followed by sample stepping.
- Deep-frozen recorded baseline/trial payloads, retained run references, unchanged serialized recorded data, and propagation of the shared seek time to the trace.

Commands executed successfully:

| Command | Result |
| --- | --- |
| `node --test tests/ui-transport-regression.test.mjs tests/ui-state.test.mjs tests/ui-export.test.mjs tests/ui-recovery-trace.test.mjs` | **33 passed, 0 failed**, exit **0** |
| `npm test` | **103 passed, 0 failed**, exit **0** |

No skipped, cancelled, or todo tests in those final runs. Full-suite duration reported by Node: **7864.3824 ms**.

## Preservation checks and limits

- Compared final app source with a pre-fix working-tree capture and asserted equality after exactly the four intended transport substitutions (line endings normalized). All other app source is unchanged, including `startPlayback`, `playFrame`, `scheduleDraw`, hidden/reduced handling, trace mounting, shared time, export code, and instrument presentation.
- The new tests execute exact app function bodies and the full actual `bindEvents()` function in Node VM, using the real `state.mjs`. DOM surfaces, renderer/evidence side effects, presentation controller, and RAF clock are fixtures. This is source-bound regression coverage, not a new live-browser acceptance claim or a trace-rendering acceptance test.
- The repository has no usable HEAD; `git rev-parse --verify HEAD` reported `Needed a single revision`. The working-tree capture, rather than an invented Git baseline, was used for the narrow source comparison.
- No release build or build command was run. Requested `npm test` includes the existing isolated static-build fixture test, which creates and removes its own fixture; no production bundle was rebuilt.
- No HTML/CSS, trace component, motion checks, dependencies, other documentation, or skills were changed by this task. No commit, publish, or server stop was performed.
- B1/B2 and the trace `finishPresentation` integration remain owned by the other child/parent. The new harness accepts a trace `finishPresentation()` fixture to accommodate that pending integration without changing app behavior here.
