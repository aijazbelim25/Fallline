# Bounded security hardening fix

## Changes

- `scripts/serve.mjs` now resolves the served root and requested file with `realpath`, then checks the canonical target remains beneath the canonical root before reading it. Existing loopback binding, method handling, and included-build startup are unchanged.
- `tests/server.test.mjs` exercises an actual outside-root filesystem link. On this Windows host, file-symlink creation returned `EPERM`; the test successfully fell back to a directory junction and verified its outside target returned HTTP 404.
- `scripts/package_source.py` expands filename exclusions for SQLite/database sidecars and common database formats, rotated logs/traces, and compressed/archive families.
- `tests/test_package_source.py` verifies explicit variants including `.sqlite3`, `.db-wal`, `.db-shm`, rotated/compressed logs, and archives are excluded while a Markdown security-review evidence file and source file remain packaged.

## Verification

- RED: the new symlink regression initially returned HTTP 200 for an outside-root target; after the realpath check it returned 404.
- `node --test tests/server.test.mjs`: 3 passed, 0 failed, 0 skipped after junction fallback was added.
- `python -m unittest tests.test_package_source -v`: 2 passed.
- `npm test`: 87 passed, 0 failed, 0 skipped.

No source maps, owned files outside the requested scope, dependencies, or the running parent server were changed. No commit was made.