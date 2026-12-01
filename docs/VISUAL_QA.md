# Visual and motion QA

## Current rebuilt redesign acceptance

The integrated source was rebuilt before these checks; no source-CSS injection was used. The served-build identity is recorded in `reports/demo-redesign/fallline-demo-facts.json` (`build_hash: 6a8c3823aa344d6a5947b2c024994b9f3ab1e284e92b67586d77e10d3d6b588c`).

- Node: 112/112; numerical probe: 17/17; independent reference: 11/11.
- Browser: 128/128 assertions in each of Chromium, Firefox and WebKit (`reports/final-redesign-browser/report.json`).
- Motion: 174/174 assertions, zero failures/pending (`reports/final-redesign-motion/report.json`). This includes the previously failing event/step transport labels, immutable recorded runs, chart seeking, reduced-motion completion and controlled hidden-document behavior.
- Layout: 11/11 checks per engine, no errors, without CSS injection (`reports/final-redesign-layout/report.json`).
- Focused accessibility: four methods, 12 passing engine-scenarios (`reports/final-redesign-accessibility/report.json`). This is not a complete assistive-technology audit.
- Delivery regressions: 26/26, including actual caption DOM and exact equality of all 701 exported B samples.
- Native Chromium component: inverse-CTM letterboxing/transforms and immediate native-transition completion pass separately.

Actual rebuilt desktop, 320px, 390px chart and comparison screenshots were visually inspected. The old reversed HTML trace key is absent (zero `.trace-key` elements). The ledger tracks no longer collapse. The chart text/endpoints are readable and contained in the inspected narrow view. Small muted stage legends remain less prominent than the specimen; narrow layouts require scrolling through evidence to reach replay. No one-screen mobile-console or comprehensive pixel review is claimed.

The captioned final demo is `reports/demo-redesign/fallline-demo.webm`; sampled decoded frames show captions, actual baseline/replay UI and a nonblank narrow B view. Its narrow sample does not show the complete specimen at once. ZIP-specific evidence lives in the companion `artifacts/` receipts, not in historical report names.

The sections below preserve earlier failures and investigations. Their then-open gates are historical, superseded only by the specific integrated results above. The hidden-document probe is controlled; native touch and a real OS-level background transition were not comprehensively audited.


## Scope and provenance

This note separates saved browser evidence from current source integration and pending final acceptance. The historical live QA reused the parent server at `http://127.0.0.1:4168`; that pass did not start or stop it or change production files. This documentation reconciliation did not rerun browser QA.

## Integrated source / final acceptance pending

`app.mjs` now imports and mounts `createRecoveryTrace`, passes actual baseline/trial payloads, forwards shared replay time, connects recorded-sample `onSeek` to replay, passes `effectiveReducedMotion`, and destroys the component on case reset. Chart integration is no longer pending. The frozen core remains `fallline-rom-1.0.1`; articulated diagnostic `1.0.3` is a separate numerical screen, with scoped evidence in `reports/mechanics-foot-identity-fix.md` rather than browser acceptance.

The inspected `reports/local-integrated-motion-green/report.json` is **not green** despite its directory name: `status: fail`, one Chromium engine-scenario, **40 assertions: 37 pass, 3 fail, 0 pending**. The failures are:

1. **Paused replay frame-loop probe:** 8 raw RAF callbacks; the global counter includes the button's tactile presentation transition, so it does not isolate scene replay work.
2. **Hidden replay probe:** 4 raw RAF callbacks. Hidden scheduling/cancellation needs correction and a rerun; this is not an OS-background-tab measurement.
3. **Chart run-immutability probe:** the comparison also includes replay time, which explicit chart seeking is supposed to change. Correct the assertion to preserve run ID/configuration/events/samples while permitting the requested seek; keep hover time-invariance separate.

The same report records a mounted native chart and passing keyboard recorded-sample/hover probes. Those scoped results do not override its failed overall status. Production/harness corrections and a rebuild are pending acceptance; no replacement passing count is asserted here. Final same-build cross-browser accessibility, motion (including live reduced motion and hidden cancellation), visual/fallback, demo recording and release/archive QA must be recorded separately. Older built-bundle results and injected-source-CSS checks below cannot close those gates.

## Historical browser snapshots

Historical acceptance numbers from the pre-redesign bundle are retained only as context: 76 Node assertions and 128 browser assertions per engine were reported before the redesign. They were not rerun here and must not certify the new bundle.

The older served bundle described below was exercised after the real worker exposed a baseline run with samples. Screenshots were taken only after that readiness condition. No FPS or hardware-performance claim is made.

### Historical commands and executed totals

```sh
py -3.12 tests/accessibility_checks.py \
  --engines=chromium,firefox,webkit --out reports/accessibility-final

py -3.12 tests/motion_checks.py \
  --engines=chromium,firefox,webkit --out reports/motion-live-final
```

### Historical accessibility baseline / table RED

`reports/accessibility-final/report.json` records **4 scenario methods and 12 executed engine-scenarios**:

- **9 pass:** model drawer focus/inert/restore, event button semantics/selected state, and small ledger contrast across Chromium, Firefox, and WebKit.
- **3 fail:** the then-pending sample-table regression, one per engine. That bundle rendered **253** rows with `tabindex="0"`; the expected roving-focus contract is exactly **1**. The failure was reproduced without changing the harness or expected behavior. Current source implements roving focus; final same-build accessibility evidence is still required.

This is an older bundle's accessibility result, not a verdict on the integrated source or a final rebuilt-bundle certificate.

### Historical targeted motion QA

`reports/motion-live-final/report.json` records **3 executed engine-scenarios and 105 assertions**:

- **98 pass**
- **4 fail**
- **3 pending**

That motion-script snapshot covered the real baseline run, 320×568 / 390×844 / 768×1024 / 1440×900 layouts, no page-wide horizontal overflow, visible `.button-primary` targets at least 44 px, paused rendering, explicit play/pause, camera and mechanism presentation motion, rapid camera choices, reduced motion before load and during animation, rapid case changes, controlled hidden-tab behavior, and page/console errors. Its chart-API check was pending because that older bundle lacked the integration. This historical pending result is superseded as an integration-status statement, not converted into a final pass.

## Historical live findings

### Passes

- All four requested viewport sizes passed the automated no-horizontal-overflow check in all three engines.
- All visible primary buttons measured at least 44×44 CSS px in those viewport checks.
- The real initial run was present and paused; paused replay did not keep a request-animation-frame loop alive.
- Camera and mechanism presentation interactions preserved run ID, time, configuration, sample count, sample values, and event data in the diagnostic snapshot.
- Rapid camera choices ended in the final explicit view with controls still available.
- Explicit Play started replay and explicit Pause stopped it; the paused loop stopped in the follow-up probe.
- Reduced-motion emulation was active before load. The reduced-motion interaction probe preserved the real run and did not produce a long frame sequence.
- Rapid `quiet` → `challenge` case changes settled on the final real challenge run and left the main controls visible.
- No page errors or console errors were observed in the exercised normal and reduced-motion flows.

### Historical failures / follow-up provenance

1. **Hidden RAF — all three engines in that bundle.** The controlled visibility probe counted raw `requestAnimationFrame` callbacks during 220 ms while the document was marked hidden: **15 Chromium, 37 Firefox, 17 WebKit**. These are historical failed probes, not scene-only counters or the current bundle's counts. The probe uses a controlled `visibilitychange` override, not an OS tab switch. Hidden scheduling remains a final acceptance gate.
2. **Reduced-motion cancellation is not consistently bounded — WebKit.** During a camera presentation animation, enabling the user Reduce presentation motion control preserved the run state, but WebKit recorded **29** raw frame callbacks in the cancellation window versus the probe bound of 20. Chromium recorded 7 and Firefox 14. Treat this as a WebKit-specific follow-up, not an FPS measurement.
3. **Chart API integration — historically pending, all three engines.** That bundle lacked the later native trace integration. Current source mounts the component and the integrated report exercises its DOM/recorded-sample contract; a diagnostics API marker is not required to establish the mount. Final chart acceptance still depends on the corrected rebuilt-bundle checks above.

## Historical independent visual inspection

The live screenshots are retained under `reports/motion-live-final/`, one set per engine and requested viewport. The Chromium captures were also inspected visually.

- At 320 px, the overall page stays within the viewport and the controls remain reachable lower in the document. The dense sample table's right-side content appears clipped/truncated within its narrow presentation, and the timeline endpoint label wraps its unit. Verify whether the table's horizontal-scroll affordance is sufficiently obvious after the redesign.
- At 1440 px, the specimen remains contained and the main hierarchy is intact. Secondary annotations are small and muted; the final sample-table heading and the final timeline tick are visibly cramped. Playback is substantially below the specimen, so the interaction relationship is weaker in the initial desktop viewport than the specimen itself.
- These are visual observations from real screenshots, not claims of measured WCAG contrast failures. The focused contrast test passed for the existing small ledger annotations.

## Source-CSS checks and remaining limits

The scene-coordinate label offset and desktop replay-gap corrections have separate injected-source-CSS RED/GREEN evidence: label overlap was checked in Chromium, Firefox and WebKit, and the gap check was reported green in Chromium. The source includes those overrides, including the 182 px trace height. Injection into an older served bundle is not final built-asset visual acceptance.

- Native touch taps and a real OS-level background-tab transition were not exercised. The hidden check is explicitly a controlled document visibility probe.
- The chart was absent only from the older snapshot; current integration does not close the final browser/motion gates.
- The historical QA pass made no production fix. No FPS claim, physical limb identity, hardware validation, or final-bundle/release certification is implied.
