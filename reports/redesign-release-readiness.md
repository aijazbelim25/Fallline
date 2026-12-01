# Integrated redesign acceptance

## Artifact boundary

This record concerns the repaired rebuilt FALLLINE application and final captioned local-browser demo, not hardware validation or a published repository. Source is modular ESM/Three.js/Anime.js; the numerical core remains `fallline-rom-1.0.1`, and the separate prescribed-trajectory articulated diagnostic remains `1.0.3`. Public embedded-source maps are intentional.

The served output identity from the successful demo is `6a8c3823aa344d6a5947b2c024994b9f3ab1e284e92b67586d77e10d3d6b588c`. The served app SHA-256 is `025574c704b80a127005903018c0471e788b65c0b1e25a365a2d78fc016453f2`; CSS is `966d30e67df927b3500ecd1be81a6f09188a35f960d4e9e8f78de983c795b4d9`. Full outputs are bound by the demo facts.

## Executed integrated checks

| Check | Actual result | Evidence |
|---|---|---|
| Node production/infrastructure suite | 112 passed; no failures/skips | `npm test` |
| Build | successful | `npm run build` |
| Numerical release probe | 17 passed | `reports/model-verification.json` |
| Independent Python reference | 11 passed | `studies/reference/05-reference-checks.py` |
| Real browser workflow | 128 assertions per engine; no failures/errors | `reports/final-redesign-browser/report.json` |
| Cross-browser motion | 174 passed; zero failed/pending | `reports/final-redesign-motion/report.json` |
| Served-build layout, no CSS injection | 11 checks per engine; no failures/errors | `reports/final-redesign-layout/report.json` |
| Focused accessibility | 4 methods, 12 passing engine-scenarios | `reports/final-redesign-accessibility/report.json` |
| Package/verifier/recorder regressions | 26 passed | `reports/redesign-acceptance-commands.json` |
| Real SVG DOM/transition regression | inverse CTM, native finish, node/data/time preservation pass | same command log |

The three browser engines are Chromium, Firefox and WebKit. Assertions and unit tests are separate evidence classes, not a combined physical-validation count. Full integrated command outputs are retained in `reports/redesign-acceptance-commands.json`.

## Review reconciliation

- B1: inverse screen CTM fixes real letterboxed selection; recorded 0.8 s is no longer incorrectly selected as 0.4 s.
- B2: real `finishPresentation()` cancels RAF/native transitions and clears dash styles. The shared app cancellation seam invokes it for effective manual/OS reduction and hidden state; source-bound tests and actual component/browser checks are distinct.
- B3: event and sample-step interruption now stops replay and synchronizes visible Play / accessible Play playback. The former three built-app failures pass after rebuild.
- R1/R2: caption/style selectors differ, real captions remain visible, and B export requires exact ID/config/full sample equality and diagnostic version.
- The late layout review's reversed duplicate HTML legend is absent from the current DOM. Chart readability/terminal tick and ledger-column regressions pass against built assets, not injected CSS.
- Filename exclusions and server containment regressions pass. Content scanning is bounded and does not imply absence of every possible secret.

## Final recorded demo

`reports/demo-redesign/fallline-demo.webm` is an actual Playwright Chromium recording: VP9, 1440×900, 25 fps, 19.44 s, 3,202,885 bytes. FFprobe succeeded; FFmpeg decoded the entire stream without reported errors. `decoded-contact.png` samples every three seconds and was visually inspected.

The baseline is `fallline-286c33f1e2e74a4d` (253 samples). The actual gear B is `fallline-008994598ffc4eb6` (701 samples), changing gear ratio 12 to 15 under the same impulse. Recorded B export matches every sample and the expected versions. All page/console/crash/external-request lists are empty. The core certificate and the separate articulated-screen envelope result remain separate; the demo does not prove hardware feasibility.

The sampled video shows readable in-frame captions, actual replay controls/traces and a nonblank narrow B view. The narrow sample frames only part of the specimen; it is not a complete full-height mobile specimen demonstration. The original pre-redesign `reports/demo/` was retained, not relabeled.

## Distribution evidence and limits

The source ZIP is created at `artifacts/Fallline-source.zip`. Archive-specific results belong to `artifacts/release-verification.json`; fresh extracted-source install/test/build reproduction belongs to `artifacts/rebuild-verification.json`. These sidecars are produced after packaging and intentionally are not self-referential members of their own archive. Inspect their actual status and archive digest; this included record does not certify a ZIP before those gates run.

`reports/release-content-privacy-scan.json` binds the final policy-selected content scan. Regex signatures, raw binary scans and sampled media inspection are bounded checks, not exhaustive semantic privacy clearance. Excluded private inputs are never read. Historical reports retain their old results and must not override the new artifact-bound evidence.

Known limits: long evidence-first scrolling on narrow screens, small muted stage legends, focused rather than comprehensive assistive-technology testing, controlled hidden-document probes rather than a full OS background-tab audit, and no native-touch lab. No FPS, hardware, continuous-time, global optimum, scientific novelty, commit or publication claim is made. The repository has no tracked baseline; hashes and exact artifact receipts anchor this handoff.
