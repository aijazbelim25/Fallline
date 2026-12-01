/** Worker transport; physical evaluation never runs in this module. */
export function createRpc(worker, { timeoutMs = 120_000 } = {}) {
  let sequence = 0;
  let closed = false;
  const pending = new Map();
  function close(message = 'Worker connection closed.') {
    if (closed) return;
    closed = true;
    for (const job of pending.values()) { clearTimeout(job.timer); job.reject(new Error(message)); }
    pending.clear();
    worker.removeEventListener('message', receive);
    worker.removeEventListener('error', crash);
    worker.removeEventListener('messageerror', unreadable);
    worker.terminate();
  }
  const crash = () => close('Simulation worker crashed. Reload to retry.');
  const unreadable = () => close('Simulation worker response could not be deserialized.');
  function receive(event) {
    const message = event.data;
    const job = pending.get(message?.id);
    if (!job) return;
    pending.delete(message.id);
    clearTimeout(job.timer);
    if (message.ok === true) job.resolve(message.data);
    else {
      const error = new Error(message.error?.message || 'The worker returned an invalid response.');
      error.name = message.error?.name || 'Error';
      job.reject(error);
    }
  }
  worker.addEventListener('message', receive);
  worker.addEventListener('error', crash);
  worker.addEventListener('messageerror', unreadable);
  return {
    request(action, config, options = {}) {
      if (closed) return Promise.reject(new Error('Worker connection closed.'));
      return new Promise((resolve, reject) => {
        const id = ++sequence;
        const timer = setTimeout(() => close('Simulation timed out. Retry with a smaller search.'), timeoutMs);
        pending.set(id, { resolve, reject, timer });
        try { worker.postMessage({ id, action, config, options }); }
        catch (error) { clearTimeout(timer); pending.delete(id); reject(error); }
      });
    },
    dispose() { close(); },
    get closed() { return closed; },
  };
}

let sharedRpc;
export function compute(action, config, options = {}) {
  try {
    if (!sharedRpc || sharedRpc.closed) {
      if (typeof Worker !== 'function') throw new Error('This browser does not support simulation workers.');
      sharedRpc = createRpc(new Worker(new URL('./worker.js', import.meta.url), { type: 'module', name: 'fallline-physics' }));
    }
    return sharedRpc.request(action, config, options);
  } catch (error) { return Promise.reject(error); }
}
