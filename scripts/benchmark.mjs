import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createCampaignManifest } from '../src/evaluation/campaign.mjs';
import { runDefaultEvaluation, runEvaluation, writeEvaluation } from './evaluate.mjs';

/** Run a campaign and write its machine-readable JSON and row-preserving CSV. */
export async function runBenchmark({ core, manifest = createCampaignManifest(), jsonPath, csvPath } = {}) {
  const report = core
    ? await runEvaluation({ core, manifest })
    : await runDefaultEvaluation({ manifest });
  const paths = await writeEvaluation(report, { jsonPath, csvPath });
  return { report, paths };
}

async function main() {
  const { report, paths } = await runBenchmark();
  console.log(`FALLLINE campaign: ${report.execution.status}; cases=${report.counts.manifestCases}; rows=${report.counts.retainedRows}; failures=${report.counts.retainedFailures}`);
  console.log(`JSON: ${paths.jsonPath}`);
  console.log(`CSV: ${paths.csvPath}`);
  if (report.execution.status !== 'complete') {
    const details = report.execution.errors?.join(' ') ?? report.execution.error ?? 'Campaign core did not complete.';
    console.error(details);
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) await main();
