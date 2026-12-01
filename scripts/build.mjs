import { build } from 'esbuild';
import path from 'node:path';
import { access, cp, mkdir, mkdtemp, readFile, rm, rename, writeFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const exists = async file => access(file).then(() => true, () => false);

export async function buildSite(directory = ROOT) {
  const root = path.resolve(directory);
  for (const entry of ['index.html', 'src/ui/app.mjs', 'src/worker.mjs']) {
    if (!await exists(path.join(root, entry))) throw new Error(`Build input missing: ${entry}`);
  }
  const stage = await mkdtemp(path.join(root, '.fallline-build-'));
  const destination = path.join(root, 'dist');
  try {
    const result = await build({
      absWorkingDir: root,
      entryPoints: { app: 'src/ui/app.mjs', worker: 'src/worker.mjs' },
      outdir: path.join(stage, 'assets'),
      bundle: true, format: 'esm', platform: 'browser', target: ['es2022'],
      minify: true, sourcemap: true, legalComments: 'linked',
      external: ['/fonts/*', '../fonts/*', './fonts/*'],
      metafile: true, logLevel: 'silent', loader: { '.woff2': 'file', '.woff': 'file', '.ttf': 'file' },
    });
    await cp(path.join(root, 'index.html'), path.join(stage, 'index.html'));
    if (await exists(path.join(root, 'public'))) await cp(path.join(root, 'public'), stage, { recursive: true });
    await mkdir(path.join(stage, 'licenses'), { recursive: true });
    for (const [name, license] of [['three', 'LICENSE'], ['animejs', 'LICENSE.md']]) {
      await cp(path.join(ROOT, 'node_modules', name, license), path.join(stage, 'licenses', `${name}.txt`));
    }
    for (const file of ['LICENSE', 'THIRD_PARTY_NOTICES.md']) {
      if (await exists(path.join(root, file))) await cp(path.join(root, file), path.join(stage, file));
    }

    const outputs = Object.entries(result.metafile.outputs).map(([file, data]) => ({
      file: path.relative(stage, path.resolve(root, file)).replaceAll('\\', '/'), bytes: data.bytes,
    })).sort((a, b) => a.file.localeCompare(b.file));
    await writeFile(path.join(stage, 'build-manifest.json'), JSON.stringify({
      application: 'FALLLINE', runtime: 'static HTTP; no remote services',
      outputs, inputs: Object.keys(result.metafile.inputs).sort(),
    }, null, 2));
    await rm(destination, { recursive: true, force: true });
    await rename(stage, destination);
    return { outputDirectory: destination, outputs };
  } catch (error) {
    await rm(stage, { recursive: true, force: true });
    throw error;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  buildSite().then(result => console.log(JSON.stringify(result, null, 2))).catch(error => {
    console.error(error.message); process.exitCode = 1;
  });
}
