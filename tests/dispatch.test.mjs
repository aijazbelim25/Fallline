import test from 'node:test';
import assert from 'node:assert/strict';
const api = await import('../src/dispatch.mjs').catch(() => null);

test('repair dispatch preserves unsuccessful searches and only audits actual repaired runs', () => {
  for (const found of [true, false]) {
    let audits = 0;
    const dispatch = api.createDispatcher({
      solve: () => { throw new Error('wrong solve route'); },
      findRepair: (config, options) => {
        assert.equal(options.kind, 'gear');
        return { found, run: found ? { id: 'repaired', certificate: true } : null, search: { evaluated: 4 } };
      },
      auditRun: () => { audits++; return { model: 'audit' }; },
    });
    const result = dispatch({ id: 2, action: 'repair', config: {}, options: { kind: 'gear' } });
    assert.equal(result.ok, true);
    assert.equal(result.data.found, found);
    assert.equal(result.data.search.evaluated, 4);
    assert.equal(audits, found ? 1 : 0);
    assert.equal(found ? result.data.run.articulated.model : result.data.run, found ? 'audit' : null);
  }
});


test('invalid messages and evaluator errors fail closed with no result payload', () => {
  let calls = 0;
  const dispatch = api.createDispatcher({
    solve: () => { calls++; throw new RangeError('Invalid mass'); },
    findRepair: () => { throw new Error('unexpected repair'); },
    auditRun: () => { throw new Error('unexpected audit'); },
  });
  for (const request of [null, { id: 0, action: 'solve' }, { id: 1, action: 'delete' }]) {
    const result = dispatch(request);
    assert.equal(result.ok, false);
    assert.equal(result.data, undefined);
  }
  assert.equal(calls, 0);
  assert.deepEqual(dispatch({ id: 2, action: 'solve', config: {} }), {
    id: 2, ok: false, error: { name: 'RangeError', message: 'Invalid mass' },
  });
});

test('dispatcher attaches independent screen without mutating canonical run', () => {
  assert.equal(typeof api?.createDispatcher, 'function', 'worker dispatch missing');
  const canonical = Object.freeze({ id: 'fixture', certificate: false });
  let calls = 0;
  const dispatch = api.createDispatcher({
    solve: config => { calls++; assert.equal(config.impulse, 2); return canonical; },
    findRepair: () => { throw new Error('wrong evaluator'); },
    auditRun: run => { assert.equal(run, canonical); return { model: 'independent fixture screen' }; },
  });
  const result = dispatch({ id: 1, action: 'solve', config: { impulse: 2 } });
  assert.equal(calls, 1);
  assert.equal(result.ok, true);
  assert.equal(result.data.certificate, false);
  assert.equal(result.data.articulated.model, 'independent fixture screen');
  assert.equal(canonical.articulated, undefined);
});
