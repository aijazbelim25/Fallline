# Release/demo readiness review

**Verdict: HOLD final demo/release acceptance.** The focused Python unit gate passes, but the recorder has a reproduced caption defect and does not enforce the documented full B-sample export comparison. Final built-asset privacy and integrated browser/video/archive acceptance remain open.

Scope: bounded review of the three release/demo scripts, their three unit-test files, related build/server/worker code and release/demo documentation. No final recording, application build, release packaging, dependency installation, publication, commit, credential use, or parent-server lifecycle operation was performed. The only intentional persistent repository write from this review is this new report. Existing tests created and cleaned synthetic fixture directories; bytecode generation was disabled. Parent source/documentation work was ongoing.

## Executed checks

From `C:/Users/aijaz/Projects/Fallline`, Windows Bash:

```bash
PYTHONDONTWRITEBYTECODE=1 TMPDIR=F:/hermes/cache/scratch TEMP=F:/hermes/cache/scratch TMP=F:/hermes/cache/scratch \
  py -3.12 -B -m unittest tests/test_package_source.py tests/test_verify_release.py tests/test_demo_recording.py -v
```

**Exit 0: 18 tests passed, no failures or skips** (`Ran 18 tests in 0.225s`): packaging 2, verifier 9, recorder 7. These are synthetic archive/path/hash and pure recorder-validation tests, not live release certification. All three scripts' `--help` commands also exited 0.

Observed tools: Python 3.12.10, Node v24.18.0, Python 3.12 Playwright, and executable `ffprobe`/`ffmpeg` version `n9.0.1-11-ge47273f4d9-20260831`. An additional isolated Chromium DOM-only diagnostic reproduced R1 below; it did not load the application or record video.

The three scripts and three tests retained the same SHA-256 identities from the unit run through the final identity check. Script identities:

| Script | SHA-256 |
|---|---|
| `scripts/package_source.py` | `2ff208d4ae6a98a93e2157dc169c627706b2e12e15ca5c2fca7d8c2b3421385a` |
| `scripts/verify_release.py` | `a8c432b0409d4ed078f288e45ec3199ec81079f7f105e61fcb9ff4111d548032` |
| `scripts/record_demo.py` | `446477fa794d5912c1b1cdb4f015aafad2e985ba6db4dd8a1290e2b24cd834ee` |

## Findings and reproductions

### R1 — Blocking: caption updates replace the stylesheet, not the visible caption

`scripts/record_demo.py:159–193` gives both the `<style>` and caption `<div>` the same `data-fallline-demo-caption` attribute. The stylesheet is appended to `<head>` first. `set_caption()` selects the first matching element, so it overwrites CSS with the caption text while leaving the actual `<div>` empty. The intended in-browser/burned-in caption mechanism therefore does **not** work in this snapshot. `test_caption_lookup_is_explicit_and_short` checks only the caption string, not the DOM target.

Minimal reproduction, with no app server or recording:

```bash
TMPDIR=F:/hermes/cache/scratch TEMP=F:/hermes/cache/scratch TMP=F:/hermes/cache/scratch py -3.12 -B - <<'PY'
from playwright.sync_api import sync_playwright
from scripts.record_demo import install_captions, set_caption
with sync_playwright() as p:
    browser = p.chromium.launch(headless=True)
    page = browser.new_page()
    page.set_content('<html><head></head><body></body></html>')
    install_captions(page)
    set_caption(page, 'repair-running')
    print(page.evaluate('''() => ({
      firstTag: document.querySelector('[data-fallline-demo-caption]').tagName,
      styleText: document.querySelector('style[data-fallline-demo-caption]').textContent,
      visibleCaptionText: document.querySelector('div[data-fallline-demo-caption]').textContent,
      position: getComputedStyle(document.querySelector('div[data-fallline-demo-caption]')).position
    })'''))
    browser.close()
PY
```

The equivalent executed diagnostic exited 0 and returned `firstTag: "STYLE"`, `styleText: "Request the finite gear repair"`, `visibleCaptionText: ""`, `position: "static"`. Owner action: target the caption element distinctly, preserve the stylesheet, and add a DOM regression before final capture. No repair was made here.

### R2 — Acceptance gap: B-export sample equality is documented but not checked

`docs/DEMO.md:28` promises comparison of the sample list against the actual trial. In `record_demo.py:408–413`, the ID and configuration are compared, but `samples` is checked only with `isinstance(..., list)`. Reproduction by inspection: an otherwise identical downloaded B object with `samples=[]` or modified sample values passes this condition, and the facts record its length. This does not establish that the current exporter is corrupt; it establishes a missing recorder acceptance check. The seven recorder unit tests do not cover downloaded-export equality. Owner action: compare the complete parsed B payload, or at least exact samples plus identity/configuration, against the live trial and add a negative regression. The release verifier already performs complete canonical baseline-export equality, but does not test trial B.

### R3 — Privacy gate remains incomplete; filename policy is not a content audit

The updated database/log/archive denylist is present and its family regression passes. Root allowlisting excludes an unrelated root-level résumé, `.env`, Git state, dependency trees and `artifacts/`. However, `package_source.py:25–35` does not generally reject ordinary private filenames inside allowed roots. Static examples: `docs/resume.pdf`, `reports/private-input.txt`, or `public/credentials.json` satisfy its inclusion predicate, while the verifier's `_private_name()` policy rejects those names. No such files were created, and no current private-content leak is asserted. Content hidden in an ordinary filename would evade both name policies.

A broader content/signature and embedded-source-map inspection was attempted, but produced no valid scan result: the initial command had a quoting syntax error, and approval for the corrected command timed out. The denied operation was not retried. Thus **private-content absence in map `sourcesContent` or all candidate archive bytes is unverified**, not passed. The final owner must complete an authorized content-level scan after the integrated rebuild and inspect the actual ZIP. Keep the intentionally public maps; do not delete them to mask this missing gate.

### R4 — Fresh evidence and presentation qualifications are still required

`reports/demo/fallline-demo-facts.json` is explicitly `artifact_label: "pre-redesign"`, with `build_provenance: null`; its historical `status: "pass"` is not redesigned-demo acceptance. `docs/DEMO.md` correctly warns about that. `docs/DEMO_SCRIPT.md:71` still references pending mechanics `1.0.2`; the required articulated diagnostic is now **1.0.3**, separately from frozen core **fallline-rom-1.0.1**. The parent updated `docs/HANDOFF.md` during this audit; its reread correctly states those versions and leaves final gates open. Do not restore the older handoff text.

## What the archive would contain

This is a read-only candidate inventory, **not a newly built or inspected release ZIP**. Before this report was added, the inclusion predicate selected 238 files, including 19 under `dist/` and 117 under `reports/`; concurrent edits can change those counts. The only root artifact ZIP observed was the historical `artifacts/Fallline-ui-v1-before-redesign.zip`.

- Included roots: `src`, `scripts`, `tests`, `docs`, `public`, `reports`, `studies`, `dist`, plus the seven explicitly allowlisted root files. `.gitignore` excluding `dist/` from Git does not exclude it from this packager.
- Existing built assets include `dist/index.html`, app JS/CSS, worker JS, three public `.map` files, linked legal comments, `build-manifest.json`, fonts, and licenses. Root `LICENSE`/`THIRD_PARTY_NOTICES.md`, `dist/licenses/three.txt`, `dist/licenses/animejs.txt`, and Barlow/IBM Plex font notices were present. Public maps embed source intentionally; the build-manifest input list contains project `src/` and third-party `node_modules/` inputs, which is not itself a completed content scan.
- Reports and studies are included as evidence, including non-local demo WebM/JSON files. Evidence is not automatically filtered for age, success or final labels.
- Excluded by the current predicate: dependency/cache/dot/local-* directories, `browser-temp`, `rerun`, runtime database families and SQLite sidecars, log/rotated-log/trace/output files, and the listed compressed/archive families. The expanded denylist is not being reported as missing. All files under root `artifacts/` are outside the allowed roots; nested `.zip` files are excluded too.
- Packaging adds `Fallline/MANIFEST.sha256`, with a SHA-256 row per included file, under one `Fallline/` ZIP root. It does not build missing/stale `dist/`, refresh reports, scan contents, or prove that evidence matches the current source.

## Actual CLI contracts and output paths

| Tool | Supported flags and behavior | Outputs |
|---|---|---|
| `package_source.py` | `--root`, `--out`; default root is repository; no build/install step | Default `artifacts/Fallline-source.zip`; JSON stdout gives path/file count/bytes/SHA-256; temporary sibling `.zip.part` is cleaned |
| `verify_release.py` | Required `--archive`, `--out`; optional `--work-dir`, `--engines chromium,firefox,webkit`; no `--port` flag | `--out` is a JSON **file**. Default engines are all three. It extracts below managed scratch, starts only its own Node child on 4179 or another free loopback port, never 4168, and removes its isolated extraction afterward. Per-engine baseline downloads are temporary and deleted, not retained next to `--out`. |
| `record_demo.py` | `--url` default `http://127.0.0.1:4168/`; `--timeout-ms` default `120000`; `--out-dir` default `reports/demo`, relative to repository; `--label {final,smoke}` default `final` | Fixed names `fallline-demo.webm`, `fallline-demo-b.json`, `fallline-demo-facts.json` below selected directory. Hidden `.recording/` stages raw video. No server lifecycle operations. |

`--label smoke` changes metadata, not filenames or packaging eligibility: use an explicit `reports/local-*` output directory as well. A failed recorder attempt can leave an older final WebM in place; require successful exit **and fresh passing facts**, not file existence.

The recorder follows a real worker path by source inspection: `src/client.mjs` creates the module worker, `worker.mjs` dispatches actual solve/repair/audit functions, and the UI sets baseline/trial from those responses. The recorder waits for nonempty baseline/trial samples, a new trial ID, the frozen core version, and a gear-only configuration change with unchanged impulse. It performs real playback and export actions; it does not inject fixture runs. This path was **not exercised against the live app in this review**. Articulated version is available at exported `articulated.model.version` but is not asserted by either script.

Recorder provenance hashes the served build manifest and its seven declared bundler outputs, not the copied HTML/fonts/licenses or every static asset. Freeze writers before recording; the hash is not a whole-site digest. The ZIP manifest covers the packaged bytes separately.

Video probing/frame extraction is available through the installed FFmpeg tools, **not automatically integrated into the recorder**. There are no recorder `--ffprobe`, `--frames`, duration-QA, or caption-visibility-QA flags. The current unit suite cannot certify readable burned-in captions or decoded frames.

## Final operational recipe — parent only, after fixes and source freeze

The following commands are a future recipe, **not executed release evidence**. Resolve R1/R2, complete the private-content gate, and integrate remaining parent acceptance findings first. Do not install dependencies or stop/restart the existing server at port 4168 as part of this recipe.

```bash
cd C:/Users/aijaz/Projects/Fallline
export PYTHONDONTWRITEBYTECODE=1
export TMPDIR=F:/hermes/cache/scratch TEMP=F:/hermes/cache/scratch TMP=F:/hermes/cache/scratch

py -3.12 -B -m unittest tests/test_package_source.py tests/test_verify_release.py tests/test_demo_recording.py -v
npm test
npm run build
node scripts/verify_numerics.mjs
py -3.12 -B tests/browser_checks.py --url http://127.0.0.1:4168 --engines chromium,firefox,webkit --out reports/browser
```

Confirm the existing server serves this frozen `dist/`, complete the parent's other visual/accessibility/motion gates, and authorize final capture only then:

```bash
py -3.12 -B scripts/record_demo.py --url http://127.0.0.1:4168/ --timeout-ms 120000 --out-dir reports/demo --label final

ffprobe -v error -select_streams v:0 -show_entries stream=codec_name,width,height:format=duration,size -of json reports/demo/fallline-demo.webm > reports/demo/fallline-demo-probe.json
ffmpeg -nostdin -v error -i reports/demo/fallline-demo.webm -f null -
mkdir -p reports/demo/qa
ffmpeg -nostdin -v error -i reports/demo/fallline-demo.webm -vf fps=1 reports/demo/qa/frame-%04d.png
```

Require positive plausible duration, a decodable nonempty 1440×900 recording, and visual inspection of all six caption phases, A/B controls and the narrow-screen segment. The source viewport briefly becomes 390×844; the configured video canvas remains 1440×900. One-frame-per-second sampling may miss a short caption, so inspect the full video or extract the relevant timestamp too. Require fresh facts with `status: "pass"`, label `final`, `recording.finalized: true`, no recorded runtime/network errors, matching B ID/configuration/exact samples, core `fallline-rom-1.0.1`, and exported `articulated.model.version == "1.0.3"`.

After the final content-level privacy review of source, reports, bundles and embedded map contents, and after all evidence is finalized:

```bash
py -3.12 -B scripts/package_source.py --root C:/Users/aijaz/Projects/Fallline --out artifacts/Fallline-source.zip
py -3.12 -B scripts/verify_release.py \
  --archive artifacts/Fallline-source.zip \
  --out reports/release-verification.json \
  --work-dir F:/hermes/cache/scratch/fallline-verifier \
  --engines chromium,firefox,webkit
```

Require verifier exit 0, top-level `status: "pass"`, and all three engine results passing. The verifier installs/builds nothing and compares each actual baseline JSON export exactly to the live extracted baseline. Inspect the actual ZIP's manifest/member list and privacy-sensitive contents as well; manifest hashes are not a private-content scanner. Keep the verification report bound to its recorded `archive_sha256`. Because the report is written **after** packaging, that newly generated report is not inside that same ZIP; do not repackage to include it without re-verifying the new ZIP identity. Any later source/build/demo edit invalidates the affected evidence.

**Handoff:** 18 focused unit tests green; caption defect reproduced; no final demo/archive claim. R1/R2 and the incomplete content-privacy/integrated acceptance gates remain for the parent. Scripts, tests, and documentation were not edited by this audit.
