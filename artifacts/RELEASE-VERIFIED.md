# FALLLINE release verification

The source package is `Fallline-source.zip`: 389 manifested files plus `MANIFEST.sha256`, 49,448,925 bytes.

SHA-256: `1c935fce5046fce19b9cb4fb3a6a7b8e55c831841a491cfaa12a6f47831f48e4`

It includes the redesigned application, built site, modular sources, tests, numerical studies, documentation, resume bullets in `docs/PORTFOLIO.md`, and the final captioned demo under `reports/demo-redesign/`. Older demo/report snapshots remain explicitly historical.

## Executed checks

- A fresh extraction of the shipped ZIP started independently of the original server. Chromium, Firefox and WebKit each passed all eight startup/export assertions. The actual baseline had 253 samples, and each JSON export matched its live run exactly. Page errors, console errors and external-request lists were empty.
- A second isolated extraction initially had no `node_modules`. Its pinned `npm ci --ignore-scripts --no-audit --no-fund`, `npm test`, `npm run build`, numerical probe and independent Python reference checks all exited zero. Results: 112 Node tests, 17 numerical checks and 11 reference tests.
- All 19 rebuilt dist files matched the archived paths and SHA-256 bytes exactly. The fresh rebuild then passed the same three-engine startup/export gate. Only owned verification servers were stopped, and the isolated work tree was removed.
- The integrated built interface passed 174 motion assertions, 128 browser assertions per engine, 11 layout checks per engine and 12 focused accessibility engine-scenarios. Chromium, Firefox and WebKit were exercised.
- Full Python discovery passed 27 tests, including real caption DOM and exact equality of the B export's 701 samples.
- The captioned demo is actual browser video: VP9, 1440×900, 25 fps, 19.44 seconds. FFprobe and a full FFmpeg decode succeeded; sampled decoded frames were inspected.
- The source ZIP matches all 387 frozen content-scan candidates plus the two separately checked audit outputs. Repeated packaging produced identical ZIP bytes. All 67 checked relative Markdown links resolve within the archive.

## Run the included build

Extract the source ZIP, enter its `Fallline` directory, and run:

```bash
node scripts/serve.mjs
```

Open the local URL printed by the server. Node is required; opening the HTML directly is not the tested worker/module path. Node v24.18.0 and npm 11.16.0 were used for this verification.

For source reproduction, the tested commands are:

```bash
npm ci --ignore-scripts --no-audit --no-fund
npm test
npm run build
node scripts/serve.mjs
```

## Receipts

- `release-verification.json`: actual archived-build extraction/startup/export results.
- `rebuild-verification.json`: fresh dependency installation, complete command outputs, byte-identical rebuild and runtime results.
- `archive-content-verification.json`: frozen-scan/archive/current-file reconciliation, deterministic repack and Markdown link results.

These receipts are deliberately outside the source ZIP to avoid self-referential certification. The companion verification ZIP also uses a `Fallline/` root; extracting it beside the source ZIP's extracted directory adds these files under `Fallline/artifacts/`.

## Limits

The reduced-order core remains `fallline-rom-1.0.1`; the separate articulated diagnostic is `1.0.3`. This is a simulation portfolio project, not hardware or physical-safety validation. Narrow layouts require scrolling, and the demo's narrow sample shows only part of the specimen. Accessibility testing was focused, not a full assistive-technology audit. Privacy checks were bounded signature/context scans and sampled media review; npm advisory auditing was not run. Public source maps intentionally expose implementation source.

No commit or publication was performed.
