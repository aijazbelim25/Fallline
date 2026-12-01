# Trace B1/B2 repair evidence

## Outcome and owned paths

B1 and the component portion of B2 are repaired in working source, with actual browser RED before production changes and final Chromium/Node GREEN. Only these task-owned paths were edited or created:

- `src/ui/recovery-trace.mjs`
- `tests/trace_dom_checks.py`
- `tests/ui-recovery-trace.test.mjs`
- `docs/TRACE_COMPONENT.md`
- `reports/trace-review-fix.md` (new)

No app, CSS, HTML, package, installation, production build, commit, publishing, shared-server or skill changes were performed by this repair. `npm test` was explicitly requested and includes its existing isolated build-fixture test; no release rebuild was invoked.

## B1: inverse screen transform

Pointer clicks and hover now transform both client coordinates using `svg.getScreenCTM().inverse()` before selecting the nearest actual recorded sample. Missing/singular/non-finite transforms cannot produce a seek. The 320 × 206 viewBox, plot constants, 12-unit instrument labels, M/L recorded paths, terminal guards and existing API behavior are unchanged.

The browser uses actual Chromium SVG matrices, not a mocked width calculation, as the independent coordinate oracle. It exercises endpoint/interior clicks and hover at 640 × 206 (horizontal letterboxing), 240 × 500 (vertical letterboxing), and 475 × 173 with rotation/nonuniform CSS scaling. Nine click coordinates and nine corresponding hover checks pass. Hover does not seek.

### Executed RED → GREEN

1. Before changing production pointer conversion, `py -3.12 tests/trace_dom_checks.py` exited **1**:
   `letterboxed recorded sample: expected 0.8, actual 0.4, size 640x206`.
   This selected the wrong existing sample, not interpolated data.
2. After the inverse-CTM change, `py -3.12 tests/trace_dom_checks.py --pointer-only` exited **0**, with all nine expected/actual times equal, native node persistence, keyboard/click seeking and `touchAction: pan-y` preserved.

## B2: synchronous finish and lifecycle safety

The additive `finishPresentation()` method:

- Invalidates/cancels pending reveal RAF work.
- Clears path dash-array, dash-offset and transition inline styles.
- Cancels active native path animation effects so computed visibility finishes immediately, not on a later frame.
- Does not seek, alter run/config/sample/event data, update replay time, or rebuild static nodes.
- Is idempotent and harmless after destruction.

The queued reveal rechecks effective reduction and hidden state. New reveals do not start while reduced/hidden. Separate presentation and render generations reject already-dequeued stale reveal callbacks and retained detached marker click/keyboard closures after replacement/destruction. A stale callback cannot clear the replacement RAF handle. Changed run identities reset hover preview; same-run updates retain existing nodes.

### Executed RED → GREEN

- With B1 already GREEN, `py -3.12 tests/trace_dom_checks.py` exited **1** at `TypeError: trace.finishPresentation is not a function`, after establishing a real active CSS reveal.
- `node --test tests/ui-recovery-trace.test.mjs` exited **1**, **9 passed / 5 failed**. Expected failures covered missing finish, uncanceled old RAF, detached destroyed-marker seeks, and missing reduced/hidden rechecks.
- Added bounded stale-preview/stale-frame regressions before their repair:
  - `py -3.12 tests/trace_dom_checks.py --pointer-only` exited **1**: `changed runs retained a stale preview`.
  - `node --test --test-name-pattern="superseded reveal" tests/ui-recovery-trace.test.mjs` exited **1**, **0 passed / 1 failed**: a superseded callback changed a detached path's dash/transition styles.
- The first finish implementation cleared inline styles but the actual browser still failed the immediate computed-offset assertion. A read-only diagnostic found inline styles empty, dash array `none`, duration `0s`, but an active offset of `142.979px`. Explicitly canceling native animation effects fixed this; no assertion was relaxed.

## Final executed verification

From `C:/Users/aijaz/Projects/Fallline`:

```sh
py -3.12 tests/trace_dom_checks.py && node --test tests/ui-recovery-trace.test.mjs && npm test
```

The chain exited **0**:

- **Chromium DOM:** all existing persistence/keyboard/click checks plus letterboxing/transformed hover/click and changed-run preview reset passed. The active native reveal had initial offset `277.253px` and active offset `142.979px`; finishing immediately produced no dash array, zero computed offset, zero transition duration and empty inline dash/transition styles. It remained finished after another 80ms. All SVG nodes, frozen recorded data and replay readout were unchanged; no seek callback fired.
- **Focused Node:** **15 passed, 0 failed**. Real component execution with a small DOM/RAF-boundary fixture covers cancellation, idempotence, frozen data/time/node preservation, replacement/destroyed marker guards, reduced/hidden queued callbacks, and stale callback handle isolation. This fixture does not stand in for the real Chromium SVG/CSS checks.
- **Full `npm test`:** **112 passed, 0 failed**, including the parent's 15 source-bound transport/reduction/visibility tests.
- `node --check src/ui/recovery-trace.mjs` and `node --check tests/ui-recovery-trace.test.mjs` both exited **0**.
- `git diff --check -- src/ui/recovery-trace.mjs tests/trace_dom_checks.py tests/ui-recovery-trace.test.mjs docs/TRACE_COMPONENT.md` exited **0**, but these paths are untracked in this repository, so this is not a baseline diff/attribution guarantee. Final file identities are provided below.

## Parent integration / remaining acceptance

The required integration is `ui.traceController?.finishPresentation()` in the shared application presentation-cancellation path, reached when manual or OS reduction becomes effective and when the document becomes hidden. The parent reported adding this call to `cancelMotion()` during this task; this agent did not edit app or transport tests. The final full suite passed those source-bound tests. Parent-owned rebuilding and built full-app/cross-browser acceptance are still required; this report does not claim a release build or full-app browser pass. B3 and unrelated UI work remain outside this ownership scope.

The component owns no preference/visibility listeners and does not mutate caller replay state. A later changed run may reveal normally once presentation is allowed again.

## Final SHA-256 identities

Computed from the on-disk bytes using `sha256sum` after the final source/test/doc edits:

| Path | SHA-256 |
| --- | --- |
| `src/ui/recovery-trace.mjs` | `561eb87287cd16ee49406ee002f1817b5d6d20bb39a66c39a2f4b58a76b7b255` |
| `tests/trace_dom_checks.py` | `ac3a3d94ea0d76c55cdafd398818a7ea9035f479df8d8ff720a380e3a4885d2f` |
| `tests/ui-recovery-trace.test.mjs` | `3d40c0371cae36b0e3c9cad82a989f7cb870dff93905090b2f2c9f4f46c61e68` |
| `docs/TRACE_COMPONENT.md` | `063d4b1a446bb5256ddee53c0bf4f4d02b783dc4b8b0d1a4c50fb0afd9ca5054` |

The final report's own checksum is returned separately to avoid a self-referential hash.
