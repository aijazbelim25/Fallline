# Visual label and grid repairs

## Reproduced defects

A real 1440×1000 browser screenshot exposed the scene orientation label overlapping the shared-time readout. The same collision reproduced at 390 and 320 CSS pixels. A second regression measured an inflated desktop gap between the specimen caption and the replay controls, caused by the evidence margin spanning auto-sized grid rows. A third regression requested a real worker-generated gear repair and exposed the trial badge overlapping the desktop time readout.

## Narrow changes

- Move `.stage-coordinate-top` to its own second metadata row (`top: 52px`).
- Size the desktop specimen grid row with `minmax(0, max-content)` so the spanning evidence margin does not inflate the gap above the replay controls.
- At widths of at least 1000px, constrain comparison A's metadata to the left half, leaving the B badge separate.

No model values, run identity, replay behavior, scientific wording, or render geometry changed.

## RED → GREEN evidence

- `tests/visual_layout_checks.py --engines chromium --out reports/local-visual-label-red`: exit 1; all three viewport label-separation checks failed with no page errors.
- The added desktop-gap regression failed against source CSS before its grid repair (`reports/local-visual-gap-red/report.json`).
- The added comparison regression failed after a real gear repair, with the previous checks passing (`reports/local-visual-comparison-red/report.json`).
- `py -3.12 tests/visual_layout_checks.py --engines chromium,firefox,webkit --css src/ui/styles.css --out reports/local-visual-source-final`: exit 0; all five checks passed in each requested engine, with no page errors.

The GREEN command above injects the current stylesheet into the served application to isolate CSS regressions while the motion owner finishes JavaScript integration. Its report explicitly says `source-css regression`. This is not final built-asset acceptance. Rebuild once integration is frozen, then run the same script without `--css` and preserve that separate report.
