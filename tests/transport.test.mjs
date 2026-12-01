import test from 'node:test';
import assert from 'node:assert/strict';

const api = await import('../src/client.mjs').catch(() => null);
test('worker RPC exposes an injectable transport factory', () => {
  assert.equal(typeof api?.createRpc, 'function', 'missing worker RPC feature');
});

class Transport extends EventTarget {
  sent = [];
  postMessage(message) { this.sent.push(message); }
  reply(message) { this.dispatchEvent(new MessageEvent('message', { data: message })); }
  terminate() { this.terminated = true; }
}

test('two simultaneous worker jobs resolve by id rather than arrival order', async () => {
  const worker = new Transport();
  const rpc = api.createRpc(worker);
  const first = rpc.request('solve', { impulse: 3 });
  const second = rpc.request('repair', { impulse: 5 }, { kind: 'gear' });
  assert.equal(worker.sent.length, 2);
  assert.notEqual(worker.sent[0].id, worker.sent[1].id);
  worker.reply({ id: worker.sent[1].id, ok: true, data: { found: true } });
  worker.reply({ id: worker.sent[0].id, ok: true, data: { certificate: false } });
  assert.deepEqual(await first, { certificate: false });
  assert.deepEqual(await second, { found: true });
  rpc.dispose();
});

test('worker-reported computation errors reject rather than becoming empty success', async () => {
  const worker = new Transport();
  const rpc = api.createRpc(worker);
  const pending = rpc.request('solve', {});
  worker.reply({ id: worker.sent[0].id, ok: false, error: { name: 'RangeError', message: 'Invalid mass' } });
  await assert.rejects(pending, { name: 'RangeError', message: 'Invalid mass' });
  rpc.dispose();
});

test('a stalled worker times out and the browser compute entry is available', async () => {
  assert.equal(typeof api.compute, 'function');
  const worker = new Transport();
  const rpc = api.createRpc(worker, { timeoutMs: 10 });
  await assert.rejects(rpc.request('solve', {}), /timed out/i);
  assert.equal(worker.terminated, true);
  rpc.dispose();
});

test('disposed and crashed transports reject pending and future work', async () => {
  for (const reason of ['dispose', 'error', 'messageerror']) {
    const worker = new Transport();
    const rpc = api.createRpc(worker);
    const pending = rpc.request('solve', {});
    const rejection = assert.rejects(pending, /closed|crash|deserial/i);
    if (reason === 'dispose') rpc.dispose();
    else worker.dispatchEvent(new Event(reason));
    await rejection;
    await assert.rejects(rpc.request('solve', {}), /closed/i);
    rpc.dispose();
  }
});
