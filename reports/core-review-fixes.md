# Core review fixes

## Changes

- **P1 — envelope capacity prefilter:** `solve` now evaluates the requested impulse against the declared time/position grid, checking actual friction/reach margins and the 401-sample actuator screen; the finite guard-probed envelope capacity is no longer a hard gate. A certified step reports the verified requested impulse as `plan.capacity` (a lower bound, not a maximum). The envelope and actuator checks remain finite and sampled.
- **P1 — event-side guard crossing:** the guard scan checks each constant-phase interval through its left-side endpoint, splits at analytic position extrema, and refines the earliest invalid boundary. The positive and negative `{impulse: ±28, friction: 0.08}` fixtures now stop at approximately `0.06519741934904359` s, before the 0.07 s latency switch.
- **P2 — bounded replay horizon:** the requested horizon and config are preserved. A step whose touchdown is beyond the replay terminal time is not certified; status is `no-certificate` (or `model-invalid` if a guard stopped replay), with no touchdown sample/event and a no-certificate event explaining that touchdown was not replayed. Planned touchdown/capture-margin values remain predictions, not replayed capture evidence.
- Bumped `MODEL_VERSION` to `fallline-rom-1.0.1` and documented the semantics and retained sampling limits in `docs/MODEL.md`.

## RED / GREEN

- **RED:** `node --test tests/core.review-regression.test.mjs` reproduced all three findings: the fixed-grid case returned `no-certificate`; the friction fixture reported `0.14216499360339666` s rather than the pre-latency root; and the 0.2 s horizon case returned `certificate: true` before its 0.31 s touchdown.
- **GREEN:** the new regression file passed **3/3**. `node --test tests/core*.test.mjs` passed **19/19**. `npm test` passed **76/76**, with 0 failures, cancellations, skips, or todos.

## Limitations

Search remains finite-grid and the actuator remains a finite sampled sizing screen (401 samples in `solve`; 2,001-point independent check remains in the existing test). The retained 65-level guard probe is an envelope estimate, not a continuous maximum. Results make no global-controller, physical-fall, or hardware-safety claim. No benchmark/campaign artifacts were regenerated.
