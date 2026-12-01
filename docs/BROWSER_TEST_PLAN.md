# FALLLINE browser acceptance plan

`tests/browser_checks.py` is an integration harness for the real built application. It drives the stable controls and the read-only `window.__fallline.getState()` diagnostics specified by `docs/CONTRACT.md`; it does not seed fake runs, replace the worker, or synthesize successful telemetry.

## Run

From the repository root, with the local application already built and serving on port 4168:

```sh
py -3.12 tests/browser_checks.py \
  --url http://127.0.0.1:4168 \
  --engines chromium,firefox,webkit \
  --out reports/browser
```

Options:

- `--url`: application URL; default `http://127.0.0.1:4168`.
- `--engines`: comma-separated Playwright engines; default `chromium,firefox,webkit`.
- `--out`: output directory; default `reports/browser`.

The harness requires Python 3.12 with Playwright and the selected Playwright browser executables installed. Headless Chromium launches with `--use-angle=swiftshader` to provide a software WebGL path where available. A server is intentionally not started by this script: build/serve lifecycle belongs to the parent integration workflow.

## Acceptance coverage

Each selected engine uses a fresh isolated browser context and performs checks against the application as served:

1. **Real startup and worker data:** wait for `getState().baseline`; validate a deterministic run ID, complete configuration, generated samples, finite representative values, and paused initial playback.
2. **Responsive layout and labels:** render and screenshot 1440×900, 1366×768, 1024×768, 768×1024, 390×844, and 320×568. At each viewport, check document/body horizontal overflow, labels on visible form inputs, and visible `.button-primary` hit targets of at least 44×44 CSS pixels.
3. **Cases:** choose challenge, gentle, negative, and quiet through `#case-select`. Require distinct diagnostic run IDs and configurations with positive challenge impulse, a smaller positive gentle impulse, negative impulse, and zero impulse respectively.
4. **Keyboard/time/replay:** use the native keyboard on `#time`, enter a timestamp in `#time-input`, play the real replay to its reported end, verify it stops, then restart at zero. Check that an initially paused replay does not keep a request-animation-frame presentation loop alive.
5. **Exports:** download and parse both JSON and CSV. Locate the exported JSON run by the exact current diagnostic ID, compare its full config, generated sample count, and representative sample values, and compare parsed CSV rows to the diagnostic sample count.
6. **Motion preferences:** dynamically emulate the OS `prefers-reduced-motion: reduce` setting and exercise `#reduce-motion` while playback is paused.
7. **Draft and stale state:** make a valid gear-ratio draft, confirm it becomes dirty/stale, run it through `#run-trial`, and check the real trial preserves impulse while changing only the selected gear ratio. Then submit an out-of-range numeric value and verify it cannot replace the prior real trial with a successful-looking result.
8. **Repairs:** run the actual `#repair-gear` and `#repair-latency` searches independently from the challenge baseline. Require a found candidate with real worker samples; compare the result configuration against its original and require that only the selected design field changes while impulse is preserved. Where change metadata is exposed, check it too.
9. **2D fallback:** exercise `?renderer=2d` and separately inject a WebGL-unavailable canvas context before application scripts execute. Both paths must expose a 2D/fallback diagnostic mode, show the fallback notice, and have actual non-background drawing in the canvas. The diagnostic run must still contain real generated worker samples; lack of GPU is not recorded as a skipped UI test.
10. **Network and runtime logs:** route and abort every runtime request except loopback HTTP(S), `blob:`, and `data:` URLs; separately intercept WebSockets and allow only loopback endpoints. Record all observed requests, blocked attempts, failed requests, console messages, uncaught page errors, and screenshots. Any attempted external request or console/page error fails that engine.

The only selectors relying on the current markup beyond contract IDs are semantic role/name locators for the numeric gear input, and `.button-primary` for primary target sizing. If app integration changes those before selector stabilization, update this harness using accessible roles/names or contract diagnostics rather than introducing dependencies on incidental DOM structure.

## Output and failure semantics

`report.json` contains an overall status and an entry per requested engine with `pass`, `fail`, or `error`, named assertion results, failures/errors, screenshots, console messages, and network records. Downloaded JSON/CSV files and screenshots are retained in the output directory. Browser launch, navigation, missing diagnostics, timeouts, or other uncaught test infrastructure problems mark the engine `error`; failed acceptance assertions mark it `fail`. The script exits zero only when every requested engine passes and exits nonzero for any failure or error. It never writes a success record for an unexecuted engine.

## Integration status

The harness has now been executed against the actual integrated application. A three-engine report passed 120 assertions per engine, including generated fallback on runtime context loss. Subsequent focused Chromium RED/GREEN cycles extend coverage to 128 assertions: timed guard-stop labeling, trial-versus-baseline provenance, tablet A/B access, the later shared replay end, interrupted disclosure motion and exact B-run JSON export on desktop. Those additional checks require a fresh all-engine run after the ongoing numerical-review corrections. Read `report.json` and the build journal rather than treating the historical counts as a certificate for a later source revision. A local syntax/CLI check or browser installation is not an application acceptance run.

The CSV checks count sample and event records separately. Runtime WebGL loss uses the driver extension when available and requires a real replacement 2D canvas, generated pixels, a visible notice, and preserved run identity. A no-WebGL engine validates genuine fallback instead; it is not marked passed without drawing. The original invalid-model status now has a timed validity-guard-stop label, distinct from computation errors and from a universal recovery-impossibility claim.

Parent review found and fixed a case-transition race: returning from the quiet case to challenge was waiting against the negative case's ID, which could let the existing quiet result satisfy the wait immediately. Case selection now captures the actual current diagnostic ID before changing the selector. `py -3.12 -m unittest tests/test_browser_harness.py -v` passes its delayed-result regression in Chromium, Firefox and WebKit (one test, three engine subtests). That test uses an explicitly isolated HTML fixture to verify the harness, not the FALLLINE model or application. Its success must not be counted as a live-app acceptance pass.
