# FALLLINE release numerical review

## Resolution status — mechanics 1.0.2

The finding below was corrected after this review. Branch continuity now crosses an off-grid touchdown only when the sampled foot fields identify the same exchanged foot; derivative stencils remain segmented and a distinct next swing limb retains its canonical branch. See `mechanics-touchdown-fix.md` and the two new regressions. The parent independently reran `npm test` (86/86 passed) and `node scripts/verify_numerics.mjs` (17/17 checks passed with mechanics 1.0.2). This resolves the reproduced finding; it is not a new exhaustive numerical review or hardware validation.

## Original verdict — mechanics 1.0.1

**One material numerical defect remains in the articulated screen; do not treat its joint-limit classification as release-complete across touchdown boundaries.** The three reviewed core fixes and the derivative / zero-capacity mechanics fixes appear logically sound in the inspected implementation and covered counterexamples. This review makes no hardware-safety or globally optimal-control claim.

## Finding — continuous IK branch resets at event segments

`src/mechanics/two-link.mjs` unwraps each IK sample against the previous sample only when both belong to the same segment (`auditRun`, around lines 437–446). `buildSegments` deliberately starts a new segment at touchdown. That is appropriate for derivative stencils, but resetting the angle branch there can hide a joint-limit crossing when the touchdown is between samples.

Reproduction: FK samples for the continuous trajectory `q1 = 3.05 + 0.2 t`, `q2 = 1`, sampled at `t = 0.01 + 0.03 i`, with a touchdown event at `0.45 s`. The `0.43 s` sample reports `q1 = 3.136` (valid); the `0.46 s` sample is physically past `π` but reports canonical `q1 = -3.141185` and remains valid, as do later samples. The event boundary reset prevents the post-event sample from unwrapping against the pre-event branch. This is a missed declared `q1Max = π` violation, not merely a derivative issue.

Keep derivative segmentation at touchdown, but preserve/select the continuous IK branch across the boundary when the trace represents the same foot/leg; add an off-grid touchdown regression where the branch crosses `π` between samples. If traces can switch physical limbs at the event, make branch continuity conditional on limb identity or otherwise document the ambiguity.

## Checks and bounds

- Inspected `src/core/model.mjs`, `src/mechanics/two-link.mjs`, both fix reports, the original counterexample reports, both regression files, and the two model documents.
- Ran `node --test tests/core.review-regression.test.mjs tests/mechanics.review-regression.test.mjs`: **8/8 passed**.
- The core requested-impulse candidate checks are no longer gated by the envelope estimate; one-sided event guards and bounded-horizon replay checks are consistent with the documented semantics. Their finite grid, finite actuator sampling, and finite guard probe remain limitations, not defects against the stated campaign scope.
- The tested nonzero-time derivatives, canonical standalone IK, and explicit unbounded-utilization aggregation work for the included regressions. The unwrapping defect above is outside the current branch-limit regression, which has no touchdown event.
- No source, test, configuration, or existing report was modified. Browser matrix and benchmark regeneration were not repeated in this bounded review.