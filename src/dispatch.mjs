/** Pure protocol adapter; dependencies are the actual scientific modules in worker.mjs. */
export function createDispatcher({ solve, findRepair, auditRun }) {
  return function dispatch(message) {
    const id = Number.isSafeInteger(message?.id) ? message.id : null;
    try {
      if (!message || !Number.isSafeInteger(id) || id < 1) throw new TypeError('Invalid computation request id.');
      if (!['solve', 'repair'].includes(message.action)) throw new TypeError('Unsupported computation action.');
      if (message.action === 'repair') {
        const result = findRepair(message.config, message.options || {});
        return { id, ok: true, data: { ...result, run: result.run ? { ...result.run, articulated: auditRun(result.run) } : null } };
      }
      const run = solve(message.config);
      return { id, ok: true, data: { ...run, articulated: auditRun(run) } };
    } catch (error) {
      return { id, ok: false, error: { name: error?.name || 'Error', message: error?.message || 'Computation failed.' } };
    }
  };
}
