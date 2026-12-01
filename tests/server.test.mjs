import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, writeFile, rm, symlink } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const api = await import('../scripts/serve.mjs').catch(() => null);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('local server rejects writes, dotfiles, encoded traversal and malformed URLs', async () => {
  await mkdir(path.join(root, 'reports'), { recursive: true });
  const fixture = await mkdtemp(path.join(root, 'reports', 'local-security-'));
  await writeFile(path.join(fixture, 'index.html'), 'read only');
  await writeFile(path.join(fixture, '.private-test'), 'not public');
  const server = api.createStaticServer(fixture);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    assert.equal((await fetch(base, { method: 'POST', body: 'x' })).status, 405);
    assert.equal((await fetch(base + '/.private-test')).status, 403);
    assert.equal((await fetch(base + '/%2e%2e%5cpackage.json')).status, 403);
    assert.equal((await fetch(base + '/%zz')).status, 400);
    assert.equal((await fetch(base + '/%00')).status, 400);
  } finally {
    await new Promise(resolve => server.close(resolve));
    await rm(fixture, { recursive: true, force: true });
  }
});

test('local server rejects symlink targets outside the served root', async t => {
  await mkdir(path.join(root, 'reports'), { recursive: true });
  const fixture = await mkdtemp(path.join(root, 'reports', 'local-symlink-root-'));
  const outside = await mkdtemp(path.join(root, 'reports', 'local-symlink-target-'));
  await writeFile(path.join(outside, 'secret.txt'), 'outside root');
  try {
    let linkUrl = '/public.txt';
    try {
      await symlink(path.join(outside, 'secret.txt'), path.join(fixture, 'public.txt'), 'file');
    } catch (error) {
      if (!['EACCES', 'EPERM', 'ENOSYS'].includes(error?.code)) throw error;
      try {
        await symlink(outside, path.join(fixture, 'public-dir'), 'junction');
        linkUrl = '/public-dir/secret.txt';
      } catch (junctionError) {
        if (['EACCES', 'EPERM', 'ENOSYS'].includes(junctionError?.code)) {
          t.skip(`symlink/junction creation unavailable on this platform: ${junctionError.code}`);
          return;
        }
        throw junctionError;
      }
    }
    const server = api.createStaticServer(fixture);
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    try {
      const base = `http://127.0.0.1:${server.address().port}`;
      assert.equal((await fetch(base + linkUrl)).status, 404);
    } finally {
      await new Promise(resolve => server.close(resolve));
    }
  } finally {
    await rm(fixture, { recursive: true, force: true });
    await rm(outside, { recursive: true, force: true });
  }
});


test('local server serves a real HTML file and headers without exposing source', async () => {
  assert.equal(typeof api?.createStaticServer, 'function', 'local static server not implemented');
  await mkdir(path.join(root, 'reports'), { recursive: true });
  const fixture = await mkdtemp(path.join(root, 'reports', 'local-server-'));
  await writeFile(path.join(fixture, 'index.html'), '<!doctype html><title>fixture</title>');
  const server = api.createStaticServer(fixture);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    const result = await fetch(base);
    assert.equal(result.status, 200);
    assert.match(result.headers.get('content-type'), /text\/html/);
    assert.equal(result.headers.get('x-content-type-options'), 'nosniff');
    assert.match(await result.text(), /fixture/);
    const head = await fetch(base, { method: 'HEAD' });
    assert.equal(head.status, 200);
    assert.equal(await head.text(), '');
    assert.equal((await fetch(base + '/src/worker.mjs')).status, 404);
  } finally {
    await new Promise(resolve => server.close(resolve));
    await rm(fixture, { recursive: true, force: true });
  }
});
