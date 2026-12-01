# Specimen visibility and comparison readout review

## Specimen visibility

The apparent empty WebGL stage was a background-tab capture, not missing robot geometry.

The browser harness initially reported `document.hidden: true`, `visibilityState: "hidden"` and `hasFocus(): false`. It had a real baseline (`fallline-286c33f1e2e74a4d`, 253 samples, time 0.43 s) and `renderMode: "webgl"`, but rendering was intentionally suspended while hidden. `Page.bringToFront` changed the document to visible and triggered the existing redraw path. The new screenshot showed the complete torso, head, articulated legs and feet within the stage. No production visibility change was needed.

The served and disk `dist/assets/app.js` matched SHA-256 `a753b4f6f59833590a04bcc872892a2aa31a8b03c41328e28b3be37aa8cef4e2` during this inspection. This is evidence for that built snapshot, not a claim about a later rebuild.

Evidence:

- [Visible baseline](specimen-visibility-review/visible-desktop.png), SHA-256 `baa3808bcc24a209944d66cbeb05b4011e71f004a7adeba641a17e928ac6cb84`.
- [Actual gear-repair comparison](specimen-visibility-review/comparison-desktop.png), SHA-256 `d9abaf90d4fafd36d41665f8c7a28ba4db608933a4f43faf088cefd409d1286d`.

The comparison was reached through the real gear-repair control and returned trial `fallline-008994598ffc4eb6`. Both figures were visibly separate, correctly labeled A/left and B/right, and unclipped. Stage overlays did not collide with either figure. This visual check makes no claim about physical robot validation.

## Comparison readout defect

Visual inspection identified crowding in the adjacent motor-demand readout. DOM measurement confirmed the governing layout defect: the long paired status occupied the auto-sized value column, collapsing the motor label column to **0 px**. The label's text then overflowed into the value.

Added behavioral checks in `tests/visual_layout_checks.py` for baseline and real comparison states at 1440, 390 and 320 px. They require a usable label column, separate label/value text bounds, and contained readout text.

RED:

```text
py -3.12 tests/visual_layout_checks.py --engines chromium --out reports/local-ledger-labels-red
```

Exit 1, 11 checks: four failures, consisting of the baseline at 320 px and comparison at all three widths; no page errors.

The narrow CSS repair uses bounded fractional columns for `.ledger-row`, allows its value cell to shrink, and limits the value children to their available width. It preserves wording, values, palette, font choices and component order.

Source-CSS GREEN:

```text
py -3.12 tests/visual_layout_checks.py --engines chromium,firefox,webkit --css src/ui/styles.css --out reports/local-ledger-labels-source-green
```

Exit 0, **11 checks passed per engine**, with no recorded errors. This run explicitly injected source CSS and is diagnostic evidence only. Final acceptance must rebuild after the independent interaction repairs and rerun this script without `--css`.
