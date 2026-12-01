import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, writeFile, readFile, rm, access } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const api = await import('../scripts/build.mjs').catch(() => null);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('static build bundles real module and worker fixtures plus CSS and public assets', async () => {
  assert.equal(typeof api?.buildSite, 'function', 'missing static build');
  await mkdir(path.join(ROOT, 'reports'), { recursive: true });
  const fixture = await mkdtemp(path.join(ROOT, 'reports', 'local-build-'));
  try {
    await mkdir(path.join(fixture, 'src/ui'), { recursive: true });
    await mkdir(path.join(fixture, 'public/fonts'), { recursive: true });
    await writeFile(path.join(fixture, 'index.html'), '<!doctype html><title>build fixture</title><script type="module" src="./assets/app.js"></script>');
    await writeFile(path.join(fixture, 'src/ui/app.mjs'), 'import "./styles.css"; document.title = "fixture built";');
    await writeFile(path.join(fixture, 'src/ui/styles.css'), '@font-face { font-family: Fixture; src: url("../fonts/fixture.woff2"); } body { color: #18292c; }');
    await writeFile(path.join(fixture, 'src/worker.mjs'), 'self.onmessage = e => self.postMessage(e.data);');
    await writeFile(path.join(fixture, 'public/fonts/NOTICE.txt'), 'test asset');
    const result = await api.buildSite(fixture);
    assert.equal(result.outputDirectory, path.join(fixture, 'dist'));
    for (const file of ['index.html','assets/app.js','assets/app.css','assets/worker.js','fonts/NOTICE.txt','build-manifest.json','licenses/three.txt','licenses/animejs.txt']) {
      await access(path.join(fixture, 'dist', file));
    }
    assert.match(await readFile(path.join(fixture, 'dist/assets/app.js'), 'utf8'), /fixture built/);
    assert.equal(await readFile(path.join(fixture, 'dist/fonts/NOTICE.txt'), 'utf8'), 'test asset');
  } finally { await rm(fixture, { recursive: true, force: true }); }
});
