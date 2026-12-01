# FALLLINE security / privacy boundary review v2

**Scope:** independent, read-only review of the current `C:/Users/aijaz/Projects/Fallline` tree. Reviewed the source packaging rule, built-runtime references, source maps, local static-server code, and high-confidence dangerous-code patterns. The Downloads resume was not accessed, and no search was performed outside the project.

## Gate result

**Conditional pass with two hardening findings and one packaging-coverage caveat.** I found no verified credential, resume, private-path, or remote-service leak in the reviewed project paths. The runtime is loopback-oriented and the current source allowlist excludes the observed old archive. Source maps are nevertheless publicly servable and contain embedded source; the static server also lacks a realpath check for symlink targets.

## Verified distribution boundary

- `scripts/package_source.py:10-23` uses an explicit root-file allowlist and the expected root directories: `src`, `scripts`, `tests`, `docs`, `public`, `reports`, `studies`, and `dist`.
- It rejects unlisted root content (including the project `artifacts` directory), hidden/dot path parts, `local-*` path parts, and the listed recursive/cache parts (`node_modules`, `__pycache__`, `.pytest_cache`, `.venv`, `browser-temp`, `rerun`). It excludes `.zip`, `.pyc`, `.log`, `.db`, `.sqlite`, and `.dmp` suffixes under allowed directories.
- A metadata-only inventory of the current tree found **204** allowlisted regular files and no suspicious allowlisted filename containing resume, environment, secret, credential, password, token, or private markers. The existing `artifacts/Fallline-ui-v1-before-redesign.zip` is present but `included(...)` returns false.
- `tests/test_package_source.py` passed: **1 test, OK**. This was the isolated synthetic fixture test, not a build or extraction test.
- The package function excludes symlink files (`not file.is_symlink()`) and excludes the selected output path. I did not build or extract the final archive; parent verification remains required.

### Coverage caveat

The suffix denylist is exact rather than family-based. It does not visibly cover variants such as `.sqlite3`, `.db-wal`, `.db-shm`, or other future database/log/archive extensions. None of those suspicious names appeared in the current allowlisted inventory, but the rule should be treated as a narrow denylist rather than a complete private-file classifier.

## Runtime reference and privacy review

- `src/client.mjs:51-57` creates only a same-origin relative module worker (`./worker.js`) and performs no `fetch`, XHR, WebSocket, EventSource, beacon, storage, or cookie access.
- Reviewed source and built-runtime URL-bearing locations. The non-local-looking strings are the SVG/XML namespace, the local demo/server default, and license/notice text; they are not runtime network destinations. Fonts are local relative files under `public/fonts` / `dist/fonts`.
- `scripts/serve.mjs:52-57` binds the application to `127.0.0.1` and defaults to port `4168`. No wildcard host bind or remote service was found.
- `src/ui/export.mjs:44-55` uses `blob:` downloads and revokes the object URL; it does not upload exported data.
- No high-confidence `eval`, `new Function`, shell execution, browser storage, cookie, or beacon pattern was found in the reviewed source/scripts. There are several `innerHTML` uses in `src/ui/app.mjs`, but the reviewed dynamic SVG values are formatted finite numeric model values and the remaining inserted markup is static or derived from fixed labels. Keep this as a maintenance-sensitive sink if future untrusted strings are added.

## Source-map exposure — finding SEC-01 (medium, intentionality required)

`scripts/build.mjs:21-24` enables `sourcemap: true`; the current `dist` contains `assets/app.css.map`, `assets/app.js.map`, and `assets/worker.js.map`. Each parsed map has `sourcesContent` populated. The maps therefore expose the bundled application source and embedded third-party source through the local static server; `dist/assets/app.js`, `app.css`, and `worker.js` also contain `sourceMappingURL` links. `scripts/serve.mjs:6-14` explicitly assigns a JSON MIME type to `.map`, so this is not merely an unreachable build artifact.

This is not evidence of a secret leak in the current scan—the source package is intentionally inspectable—but it is a distribution/privacy decision. If the runtime artifact is meant to reveal only the built app, ship maps separately or disable `sourcesContent`/production maps. If inspectability is intentional, document that source maps are public and retain the parent archive/extraction check.

## Local static-server review

`serve.mjs:26-48` has good baseline controls: only `GET` and `HEAD`, one URL decode, backslash normalization, NUL rejection, rejection of dot-prefixed segments, `path.resolve` plus `path.relative` containment, 404 for non-files/missing paths, and `X-Content-Type-Options: nosniff`, `Cache-Control: no-store`, and `Referrer-Policy: no-referrer`. The existing `tests/server.test.mjs` covers POST, dotfile, encoded `..\\` traversal, malformed percent encoding, NUL, HEAD, and the non-source serving boundary.

### Finding SEC-02 (low/medium hardening gap): symlink target escape

The containment check is lexical (`path.resolve` / `path.relative`) and the server then calls `stat`/`readFile`. A symlink placed beneath the served root could therefore resolve to a file outside the root while still having an in-root lexical pathname. The source packager filters symlink files, which reduces archive risk, but the server itself does not use `realpath`/`lstat` to enforce target containment. No symlink exploit was exercised, and no source change was authorized for this review. A hardened server should reject symlinks or realpath the requested target and verify the real target remains under the real root.

I did not start or stop the application server. The path conclusions above are from code inspection and the existing representative tests; they are not a claim that the live server or final archive was tested.

## Limitations / required parent follow-up

- A regex negative is not a complete security audit; this review is a bounded high-confidence scan, not fuzzing, dependency auditing, or a filesystem-wide secret scan.
- Parent should separately build, list, extract, and inspect the final archive, including confirming no source-map or private/local artifacts are unintentionally present.
- Parent should decide whether source-map availability is an intentional inspectability feature. If not, treat SEC-01 as a release blocker for the runtime artifact.
