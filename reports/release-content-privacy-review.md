# Release content/privacy review: frozen packaging snapshot

Evidence timestamp (UTC): `2026-12-01T17:19:20.915560+00:00`. This refresh supersedes the earlier blocked/diagnostic scan and its old counts. It binds the repaired rebuilt application, both explicitly labeled demo generations, and the final documentation before packaging. It is a bounded content scan, not proof that every possible secret, pixel or execution path is safe.

## Actual coverage

| Measure | Result |
|---|---:|
| Eligible nonprivate candidates / fully read and hashed | 387 / 387 |
| Candidate bytes | 79530131 |
| Dist files / bytes | 19 / 4732094 |
| Parsed public maps | 3 |
| Embedded entries / content strings / UTF-8 bytes | 33 / 33 / 2526876 |
| Missing / null / empty embedded strings | 0 / 0 / 0 |
| Map parse failures / content length mismatches | 0 / 0 |
| Rehashed files / detected drift | 387 / 0 |
| Blocked candidates / encountered private-name rejections | 0 / 0 |
| Pruned excluded directories | 44 |

The before/after inventory and policy identities match; no byte drift or blocked read was detected. This stability does not authorize later changes without rescanning.

Formats: 202 text files, 8 TrueType fonts, 175 PNG images and 2 WebM videos. All candidate bytes were hashed and signature-scanned. All 175 current PNGs separately passed Pillow structural decoding/verification. All eight fonts load and identify as the bundled Barlow/IBM Plex Mono families. FFprobe identifies both videos as VP9-only video streams (no audio); the new demo also passed a full FFmpeg decode and sampled-frame visual inspection. These media checks are not exhaustive semantic pixel/privacy review, OCR or steganography analysis.

## Selection and exclusions

Selection applies the current packager allowlists/exclusions and the release verifier's private-path policy before content reads. Only allowed roots are enumerated. Private/dot/local/cache/dependency paths are pruned, not inspected. Links/reparse points, special files and path/handle identity drift fail closed. No private resume input, credential file, map-referenced filesystem target or external URL is opened. Filesystem-reference matches do not imply those referenced files were read.

Two self-referential outputs are excluded from the candidate aggregate: this report and `reports/release-content-privacy-scan.json`. They require separate sanitization and ordinary final ZIP manifest hashes. The reusable scanner remains in managed scratch, outside production. Its JSON reports rule IDs and sanitized locations, not matched credentials or personal-contact values.

## Disposition

- Credential rules produced zero implemented secret/token/private-key/authenticated-URL signature matches. Regex absence is not proof of absence.
- No decoded-text email/phone matches were classified as personal contacts. Four email-shaped raw PNG matches occur in compressed IDAT data, not contact text metadata. The images were structurally decoded but not exhaustively OCRed.
- Resume matches are documentary/test-fixture markers, not actual resume contents.
- The remaining six lexical filesystem review hits were inspected: the map hit is escaped public vendor documentation about keyframe stride (`S:` followed by escaped newlines); the Chrome installation path is ordinary executable-location documentation; two `/Home/End` hits describe keyboard controls; two drive-path literals are deliberate archive-rejection fixtures. They are not embedded private filesystem contents. The earlier personal Python executable location was replaced with portable launcher guidance.
- Other project/scratch path references are reproducibility metadata, not files opened by this audit. Compressed-image and unconfirmed binary-byte signatures are not promoted to confirmed contacts, credentials or network connections.

### Actual rule/classification counts

| Rule / classification | Count |
|---|---:|
| `CONTACT-EMAIL\|compressed-image-data-signature` | 4 |
| `CONTACT-RESUME\|documentary-marker-review` | 1 |
| `CONTACT-RESUME\|test-fixture-review` | 2 |
| `PATH-ABSOLUTE\|binary-byte-signature-unconfirmed` | 8 |
| `PATH-ABSOLUTE\|compressed-image-data-signature` | 103 |
| `PATH-ABSOLUTE\|managed-scratch-path` | 43 |
| `PATH-ABSOLUTE\|private-filesystem-reference-review` | 4 |
| `PATH-ABSOLUTE\|project-operational-path` | 88 |
| `PATH-HOME\|private-filesystem-reference-review` | 2 |
| `PATH-HOME\|project-operational-path` | 8 |
| `URL-REFERENCE\|binary-byte-signature-unconfirmed` | 18 |
| `URL-REFERENCE\|reference-not-connection` | 817 |

## Intentionally public source maps

Every embedded string and original map has a SHA-256 in the JSON evidence. All 33 entries have nonempty contents, with no missing/null/invalid/parse/length errors. Public source exposure is intentional; maps were not removed to evade inspection.

| Map | SHA-256 | Entries |
|---|---|---:|
| `dist/assets/app.css.map` | `2fd966e826b5087bd1ca6e62dcc7a7daa8d4ff4cf0a0d091d49a843057f53053` | 1 |
| `dist/assets/app.js.map` | `2c4291c448e5725e477cd53692fd844b07f10d038f5f8c845ce2cd4445ef4455` | 28 |
| `dist/assets/worker.js.map` | `b6d2a6a2f8b410a148ed1aea7edee0bc7865e459ad9972fb38971cf7bea10c34` | 4 |

## Runtime endpoints and dynamic limits

The static sink screen separates executable resource operations from documentary URLs. Literal-external destination categories total zero. First-party worker construction, message passing and local Blob exports remain local mechanisms; unresolved dynamic/vendor expressions remain lexical review limits, not proof of whole-program reachability.

Actual integrated browser and demo exercises separately recorded no page/console/crash errors or non-loopback network requests. Final extracted-archive runtime evidence is recorded in its external `artifacts/release-verification.json` receipt after packaging. Browser coverage is exercised paths only; it does not prove every possible future network path is absent.

## Current policy and test evidence

The private-name selection guard and realpath-containment repairs are present. Fresh scanner self-tests pass 23/23. The full Python discovery gate passes 27/27, including the caption DOM, actual worker/export equality, package exclusions and manifest/path fixtures; the narrower delivery group separately passes 26/26. The current integrated Node suite passes 112/112. See `redesign-release-readiness.md` for the distinct rebuilt-browser/numerical evidence classes.

| Policy | SHA-256 |
|---|---|
| `scripts/package_source.py` | `6b66d6ebb2e7f2ea5cc45d54996397a5066158436807e26f793894fd536225f2` |
| `scripts/verify_release.py` | `a8c432b0409d4ed078f288e45ec3199ec81079f7f105e61fcb9ff4111d548032` |

## Snapshot identities

Manifests use path-sorted SHA-256, two spaces, relative POSIX path and LF. Audit outputs are not self-included.

| Identity | SHA-256 |
|---|---|
| Candidate manifest | `90c4a7101ea87bd62e576fa66d586e4772ddc5be1f87367c5b5c603c75463109` |
| Dist manifest | `08255d020b7154c59139245c96a3d357839eecce88e18046af803b74c37c8594` |
| Embedded-content manifest | `06fa393c39e888fd974d7351a48a745a2c7cf28d24e30d20612d1ca63aa10bd6` |
| Reusable scanner | `1aaf80117091e5a9f74fb052687e5351b751a149a8b38d82ab175a7d4ddb80bb` |

From this repository directory, the exact successfully exercised rerun is:

```bash
PYTHONDONTWRITEBYTECODE=1 py -3.12 -B F:/hermes/cache/scratch/fallline-release-audit/scan_release_privacy.py --self-test
PYTHONDONTWRITEBYTECODE=1 py -3.12 -B F:/hermes/cache/scratch/fallline-release-audit/scan_release_privacy.py
```

Exit zero means stable/no blocked candidates, not universal privacy/security clearance. Freeze writers, rebuild when application inputs change, rerun, inspect contextual findings and refresh this narrative before distribution. Candidate/ZIP manifest reconciliation and final runtime/source-rebuild receipts are separate post-package checks. No commit or publication is asserted.

