# Mechanics foot/contact inference fix — articulated diagnostic 1.0.3

## Outcome and bounded change

Fixed the exact elevated-distinct-foot counterexample in `reports/final-numerical-review.md`. At the off-grid touchdown boundary, matching scalar swing/stance x values no longer permit branch carry-over when the observed foot is not at the core's grounded stance contact.

Changed only:

- `src/mechanics/two-link.mjs`
- `tests/mechanics.review-regression.test.mjs`
- `docs/MECHANICS.md`
- `reports/mechanics-foot-identity-fix.md` (this report)

The existing private continuity predicate now receives the already-resolved foot coordinates used by IK. It retains the existing finite preceding/current scalar swing-x and current stance-x requirements, and additionally requires the observed foot to match `(stanceFoot, 0)`. Scalar swing/stance x equality, observed foot/contact x equality, and observed foot/ground z equality each use the existing `1e-9` m comparison tolerance. Coordinate-object precedence is therefore shared with IK rather than bypassed by scalar contact aliases. The articulated diagnostic version is `1.0.3`.

No changes were made to derivative segmentation/stencils, IK itself, joint limits, the frozen core model or its payload, UI/chart integration, or global release/probe artifacts. No limb IDs, commits, browser work, or skill edits were introduced.

## Strict RED → GREEN evidence

All new behavior tests were written and run against unchanged production code before the fix.

### RED: exact review counterexample

Command:

```bash
node --test --test-name-pattern='elevated distinct swing foot' tests/mechanics.review-regression.test.mjs
```

Exit code **1**; **1 test, 0 passed, 1 failed**. The failure was the reproduced wrong angle, not a setup/import failure:

```text
AssertionError [ERR_ASSERTION]: 3.163431298257349 != -3.119754008922237
```

The fixture uses independent `q(t) = [3.05 + 0.2t, 1]`, times `0.01 + 0.03i`, and touchdown at `0.45` s. Post-event the distinct swing foot is 1 cm below the FK continuation, still above ground, while its scalar x equals `stanceFoot`. The expected new-segment angles come from standalone canonical IK for the observed pose.

### RED: focused suite before production changes

After correcting the original same-foot fixture's contact geometry and adding separate contradictory observed-`foot` height/x regressions, ran:

```bash
node --test tests/mechanics.review-regression.test.mjs tests/mechanics.test.mjs
```

Exit code **1**; **22 tests, 19 passed, 3 failed, 0 skipped**. Only the three new contact-inference regressions failed:

- Elevated distinct swing foot with matching scalar stance x: `3.163431298257349 != -3.119754008922237`.
- Elevated observed `foot` object despite scalar `swingHeight = 0`: the same erroneous full-turn carry-over.
- Horizontally different observed `foot` object despite matching scalar contact fields: `3.156107136335664 != -3.127078170843922`.

The corrected same-foot crossing fixture, existing distinct-x limb fixture, and both analytic derivative tests all passed before the production fix. Thus the fixture correction did not create or hide the reported RED.

### GREEN: same reproducer and focused suite

Reran both commands after the narrow predicate change:

```bash
node --test --test-name-pattern='elevated distinct swing foot' tests/mechanics.review-regression.test.mjs
node --test tests/mechanics.review-regression.test.mjs tests/mechanics.test.mjs
```

Both exited **0**. The exact reproducer passed **1/1**; the focused suite passed **22/22**, with **0 failed and 0 skipped**.

A separate in-memory Node assertion exercised the exact review fixture without writing a probe artifact. It asserted diagnostic version `1.0.3`, exact equality of audit and standalone canonical IK arrays, and sample validity. Output at the sample nominally at `0.46` s (`0.45999999999999996` in binary floating point):

```json
{
  "version": "1.0.3",
  "observedFoot": {
    "x": -0.7237809217133009,
    "z": 0.3142137747515853
  },
  "stanceFoot": -0.7237809217133009,
  "canonicalQ": [-3.119754008922237, 0.9782854714159086],
  "auditQ": [-3.119754008922237, 0.9782854714159086],
  "valid": true,
  "unavailable": []
}
```

### GREEN: full project tests

```bash
npm test
```

Exit code **0**; **91 tests, 91 passed, 0 failed, 0 skipped**. This is the current full-suite result, not the parent's earlier 88-test check or the review's older platform-specific skipped-test result.

## Original crossing fixture remains meaningful

The prior same-exchanged-foot fixture paired matching scalar swing/stance x values with an elevated post-contact foot. Under the actual core convention the stance foot is at world z = 0, so those coordinates contradicted its claimed grounded exchange.

The fixture now retains exactly the independent analytic joint trajectory `q(t) = [3.05 + 0.2t, 1]`. Before touchdown, a prescribed positive foot height `(0.45 - t)^2` reaches zero at contact; afterward the foot stays at its touchdown x and ground-zero height. The sampled base is reconstructed as world foot minus the FK relative displacement. This changes the fixture's world-frame base/contact geometry, not the analytic joint trajectory, to make its claimed exchange consistent.

Assertions now explicitly verify a fixed grounded post-contact foot, the analytic angles at every sample, pre-crossing `q1 = 3.136` at `0.43` s, and post-crossing `q1 = 3.142 > π` at `0.46` s with `valid = false` and `joint-limit`. Pre-crossing derivatives remain `qd = [0.2, 0]` and `qdd = [0, 0]`. No joint limit or existing numerical assertion tolerance was widened.

The independent piecewise quadratic derivative test was left unchanged and still checks both sides of the off-grid event: at `0.43` s, `qd = [0.844, -0.128]`, `qdd = [0.8, 0.4]`; at `0.46` s, `qd = [-0.186, 0.39]`, `qdd = [1.4, -1]`. The ordinary distinct-swing-foot canonical-branch test also remains passing.

## Exact inference limits and integration handoff

This is a **source-convention-based continuity inference, not proof of physical limb identity**. The payload supplies no persistent limb IDs or arbitrary terrain/contact heights. A finite preceding swing x indicates the existing source convention; it is not required to equal the later contact x because the foot can move between samples around an off-grid event. Branch carry-over is rejected if the resolved current foot contradicts the ground-zero contact, even when scalar aliases claim equality.

Two distinct feet coincident at the same grounded point remain indistinguishable from these inputs. Sparse samples also cannot reveal arbitrary unobserved joint revolutions. The fix does not add identity evidence, solve contact dynamics, establish tracking, alter the reduced-order certificate, or validate hardware.

No blocking issue remains for the requested bounded counterexample. The global documentation and release probe were deliberately not updated or rerun here; the integration owner retains that work.
