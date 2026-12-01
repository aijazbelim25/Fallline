import test from 'node:test';
import assert from 'node:assert/strict';
import { runToCsv, runToJson, downloadName, isFiniteNumber, displayValue } from '../src/ui/export.mjs';

const run = {
  id: 'demo-1',
  modelVersion: 'fallline-v1',
  status: 'captured',
  certificate: true,
  config: { impulse: 12.5, gearRatio: 14 },
  events: [{ id: 'impulse', t: 0, type: 'impulse', label: 'Impulse', detail: '12.5 N·s' }],
  samples: [
    { t: 0, x: 0, v: 1, phase: 'latency', motorRequired: null, motorAvailable: null },
    { t: 0.1, x: 0.1, v: 0, phase: 'capture', motorRequired: 2, motorAvailable: 4 },
  ],
};

test('JSON export is the exact run payload with no synthetic display fields', () => {
  const exported = JSON.parse(runToJson(run));
  assert.deepEqual(exported, run);
});

test('CSV export includes all sample columns and leaves unsupported values empty', () => {
  const lines = runToCsv(run).trim().split(/\r?\n/);
  assert.match(lines[0], /^recordType,runId,modelVersion,status,certificate,config,eventId,eventType,eventLabel,eventDetail,eventConstraint,eventTime,t,x,v,phase,motorRequired,motorAvailable$/);
  assert.equal(lines.length, 4);
  assert.equal(lines[1].split(',')[0], 'event');
  assert.equal(lines[1].includes('Impulse'), true);
  assert.equal(lines[2].split(',')[0], 'sample');
  assert.equal(lines[2].endsWith('0,0,1,latency,,'), true);
  assert.equal(lines[3].endsWith('0.1,0.1,0,capture,2,4'), true);
});

test('export names are stable and safe for a run identity', () => {
  assert.equal(downloadName(run, 'json'), 'fallline-demo-1.json');
  assert.equal(downloadName({ id: 'A/B bad' }, 'csv'), 'fallline-A-B-bad.csv');
});

test('display values distinguish unavailable data from finite zero', () => {
  assert.equal(isFiniteNumber(0), true);
  assert.equal(isFiniteNumber(Number.NaN), false);
  assert.equal(displayValue(0, 'N·m'), '0 N·m');
  assert.equal(displayValue(null, 'N·m'), 'Unavailable');
});
