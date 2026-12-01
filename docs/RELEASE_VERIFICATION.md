# FALLLINE extracted-release verification

`verify_release.py` certifies an already-created FALLLINE source archive. It does
not create a ZIP, build `dist`, install npm packages, or claim that a missing
final release exists.

## Prerequisites

- Python 3.12 (`py -3.12`)
- Node 24.18.0 (or the project-supported Node runtime)
- Playwright for that Python interpreter, with Chromium, Firefox, and WebKit
  installed

The archive must have the shape produced by `scripts/package_source.py`: one
`Fallline/` root, regular files, and `Fallline/MANIFEST.sha256`. The manifest
uses the strict format `sha256  relative/path`. A root `.gitignore` is the only
allowed dot-path exception. Private names, traversal, duplicate members,
symlinks, special files, and unlisted or mismatched manifest files fail before
extraction.

## Unit fixture gate

These tests exercise only manifest parsing, SHA-256 verification, ZIP path
safety, symlink rejection, and managed-scratch policy. They do **not** certify
the live application:

```text
py -3.12 -m unittest tests/test_verify_release.py -v
```

## Release verification

Run this after the parent agent has packaged the integrated release:

```text
py -3.12 scripts/verify_release.py \
  --archive artifacts/Fallline-source.zip \
  --out artifacts/release-verification.json \
  --work-dir F:/hermes/cache/scratch/fallline-verifier
```

`--archive` must point to the archive being verified; the command does not
substitute a fixture or invent a baseline. `--out` is written on both success
and failure. The process exits `0` only when archive validation, extracted
startup, every selected browser engine, and the exact JSON export check pass.

The verifier:

1. Validates the `Fallline/` root, ZIP member paths, duplicates, symlink/special
   entries, private paths, manifest membership, and SHA-256 bytes before
   extraction.
2. Extracts into a unique directory below
   `F:/hermes/cache/scratch` and removes that directory during cleanup. A
   supplied `--work-dir` must also be below that managed root; system temporary
   directories are not accepted.
3. Starts only the extracted `scripts/serve.mjs` with `PORT=4179` when that
   port is free, otherwise a separate free loopback port. Port `4168` is never
   selected, so a parent server there is not stopped, reused, or probed.
4. Uses the installed Playwright Chromium, Firefox, and WebKit engines. Each
   engine must receive a real local HTTP response, reach a worker-produced
   baseline with a non-empty run ID and samples, and report no page errors,
   console errors, or external requests.
5. Clicks the real `Run JSON` export. The parsed export is compared to the live
   baseline using canonical JSON, including exact run ID, configuration, and
   complete sample list. No fixture samples or expected run ID are supplied by
   the verifier.
6. Stops only the Node child process it started, even when a check fails.

To run a single installed engine while debugging the release gate, use the
optional selector (the default is all three):

```text
py -3.12 scripts/verify_release.py \
  --archive artifacts/Fallline-source.zip \
  --out artifacts/release-verification-chromium.json \
  --work-dir F:/hermes/cache/scratch/fallline-verifier \
  --engines chromium
```

A passing report records the archive digest, validated file count, selected
server port, and per-engine baseline IDs/sample counts plus export assertions.
It does not replace the parent server or publish a release.
