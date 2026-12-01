import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_PARAMS,
  forwardKinematics,
  inverseKinematics,
  auditRun
} from '../src/mechanics/two-link.mjs';

const close = (actual, expected, tolerance = 1e-8) => {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} != ${expected}`);
};

function runFromJointTrajectory(times, jointAt, events = []) {
  const samples = times.map((t) => {
    const q = jointAt(t);
    const relativeFoot = forwardKinematics(q, DEFAULT_PARAMS);
    return {
      t,
      x: 0,
      z: DEFAULT_PARAMS.hipHeight,
      swingFoot: relativeFoot.x,
      swingHeight: DEFAULT_PARAMS.hipHeight + relativeFoot.z
    };
  });
  return { config: { height: DEFAULT_PARAMS.hipHeight }, samples, events };
}

function runWithTouchdownIdentity(times, jointAt, touchdown) {
  const touchdownFoot = forwardKinematics(jointAt(touchdown), DEFAULT_PARAMS);
  const samples = times.map((t) => {
    const q = jointAt(t);
    const relativeFoot = forwardKinematics(q, DEFAULT_PARAMS);
    const landed = t >= touchdown;
    // Preserve the independent q(t), but move the base so the exchanged foot
    // reaches ground zero and stays at its touchdown position after contact.
    const swingFoot = landed ? touchdownFoot.x : relativeFoot.x;
    const swingHeight = landed ? 0 : (touchdown - t) ** 2;
    return {
      t,
      x: swingFoot - relativeFoot.x,
      z: swingHeight - relativeFoot.z,
      stanceFoot: landed ? swingFoot : 0,
      swingFoot,
      swingHeight,
      phase: landed ? 'capture' : 'swing'
    };
  });
  return {
    config: { height: DEFAULT_PARAMS.hipHeight },
    samples,
    events: [{ t: touchdown, type: 'touchdown' }]
  };
}

test('audit differentiates quadratic joint motion at samples on both sides of off-grid touchdown', () => {
  const touchdown = 0.45;
  const pre = (t) => [0.4 + 0.5 * t + 0.4 * t ** 2, 1 - 0.3 * t + 0.2 * t ** 2];
  const qAtTouchdown = pre(touchdown);
  const trajectory = (t) => t < touchdown
    ? pre(t)
    : [
      qAtTouchdown[0] - 0.2 * (t - touchdown) + 0.7 * (t - touchdown) ** 2,
      qAtTouchdown[1] + 0.4 * (t - touchdown) - 0.5 * (t - touchdown) ** 2
    ];
  const times = Array.from({ length: 31 }, (_, index) => 0.01 + 0.03 * index);
  const audit = auditRun(
    runFromJointTrajectory(times, trajectory, [{ t: touchdown, type: 'touchdown' }]),
    { params: { ...DEFAULT_PARAMS, includeMotorInertia: false } }
  );
  const before = audit.samples.find((sample) => Math.abs(sample.t - 0.43) < 1e-12);
  const after = audit.samples.find((sample) => Math.abs(sample.t - 0.46) < 1e-12);

  assert.ok(before && after, 'fixture must contain samples at 0.43 and 0.46 s');
  assert.equal(before.valid, true);
  assert.equal(after.valid, true);
  before.qd.forEach((value, joint) => close(value, [0.844, -0.128][joint]));
  before.qdd.forEach((value, joint) => close(value, [0.8, 0.4][joint]));
  after.qd.forEach((value, joint) => close(value, [-0.186, 0.39][joint]));
  after.qdd.forEach((value, joint) => close(value, [1.4, -1][joint]));
});

test('audit reports independently specified quadratic qd and qdd at a nonzero sample time', () => {
  const trajectory = (t) => [0.3 + 0.6 * t + 0.25 * t ** 2, 0.9 - 0.4 * t + 0.15 * t ** 2];
  const times = Array.from({ length: 81 }, (_, index) => index / 100);
  const audit = auditRun(
    runFromJointTrajectory(times, trajectory),
    { params: { ...DEFAULT_PARAMS, includeMotorInertia: false } }
  );
  const sample = audit.samples.find((entry) => Math.abs(entry.t - 0.37) < 1e-12);

  assert.ok(sample && sample.valid);
  sample.qd.forEach((value, joint) => close(value, [0.785, -0.289][joint]));
  sample.qdd.forEach((value, joint) => close(value, [0.5, 0.3][joint]));
});

test('standalone IK returns a canonical angle equivalent to the forward-generated pose', () => {
  const original = [3.05, 1];
  const foot = forwardKinematics(original, DEFAULT_PARAMS);
  const solved = inverseKinematics(foot.x, foot.z, DEFAULT_PARAMS);
  const roundTrip = forwardKinematics(solved, DEFAULT_PARAMS);

  close(solved[0], original[0]);
  close(roundTrip.x, foot.x);
  close(roundTrip.z, foot.z);
});

test('audit preserves the continuous IK branch across an off-grid touchdown for the same foot', () => {
  const touchdown = 0.45;
  const times = Array.from({ length: 31 }, (_, index) => 0.01 + 0.03 * index);
  const run = runWithTouchdownIdentity(times, (t) => [3.05 + 0.2 * t, 1], touchdown);
  const landed = run.samples.filter((sample) => sample.t >= touchdown);
  assert.ok(landed.every((sample) => sample.swingHeight === 0
    && sample.swingFoot === sample.stanceFoot && sample.swingFoot === landed[0].swingFoot));
  const audit = auditRun(run, { params: { ...DEFAULT_PARAMS, includeMotorInertia: false } });
  const beforeCrossing = audit.samples.find((sample) => Math.abs(sample.t - 0.43) < 1e-12);
  const afterCrossing = audit.samples.find((sample) => Math.abs(sample.t - 0.46) < 1e-12);

  assert.ok(beforeCrossing && afterCrossing, 'fixture must contain samples at 0.43 and 0.46 s');
  assert.equal(beforeCrossing.valid, true);
  close(beforeCrossing.q[0], 3.136, 1e-8);
  beforeCrossing.qd.forEach((value, joint) => close(value, [0.2, 0][joint]));
  beforeCrossing.qdd.forEach((value) => close(value, 0));
  assert.equal(afterCrossing.valid, false);
  assert.ok(afterCrossing.unavailable.includes('joint-limit'));
  close(afterCrossing.q[0], 3.142, 1e-8);
  assert.ok(afterCrossing.q[0] > Math.PI);
  for (const sample of audit.samples) {
    close(sample.q[0], 3.05 + 0.2 * sample.t);
    close(sample.q[1], 1);
  }
});

test('audit does not unwrap a different swing limb across touchdown', () => {
  const touchdown = 0.45;
  const times = Array.from({ length: 31 }, (_, index) => 0.01 + 0.03 * index);
  const run = runFromJointTrajectory(times, (t) => [3.05 + 0.2 * t, 1], [{ t: touchdown, type: 'touchdown' }]);
  for (const sample of run.samples.filter((entry) => entry.t >= 0.46)) {
    sample.phase = 'capture';
    sample.stanceFoot = sample.swingFoot + 0.2;
  }
  const audit = auditRun(run, { params: { ...DEFAULT_PARAMS, includeMotorInertia: false } });
  const afterTouchdown = audit.samples.find((sample) => Math.abs(sample.t - 0.46) < 1e-12);

  assert.ok(afterTouchdown);
  assert.equal(afterTouchdown.valid, true);
  close(afterTouchdown.q[0], 3.05 + 0.2 * 0.46 - 2 * Math.PI, 1e-8);
});

test('audit keeps an elevated distinct swing foot canonical when its x equals stance after off-grid touchdown', () => {
  const touchdown = 0.45;
  const times = Array.from({ length: 31 }, (_, index) => 0.01 + 0.03 * index);
  const run = runFromJointTrajectory(times, (t) => [3.05 + 0.2 * t, 1], [{ t: touchdown, type: 'touchdown' }]);
  for (const sample of run.samples.filter((entry) => entry.t >= touchdown)) {
    sample.phase = 'capture';
    sample.stanceFoot = sample.swingFoot;
    sample.swingHeight -= 0.01;
  }
  const observed = run.samples.find((sample) => Math.abs(sample.t - 0.46) < 1e-12);
  assert.ok(observed.swingHeight > 0, 'the distinct swing foot is above the ground-zero stance foot');
  assert.equal(observed.swingFoot, observed.stanceFoot, 'matching x alone must not imply the same physical foot');
  const canonical = inverseKinematics(observed.swingFoot - observed.x, observed.swingHeight - observed.z, DEFAULT_PARAMS);
  close(canonical[0], -3.1197540089, 1e-10);

  const audit = auditRun(run, { params: { ...DEFAULT_PARAMS, includeMotorInertia: false } });
  const afterTouchdown = audit.samples.find((sample) => Math.abs(sample.t - 0.46) < 1e-12);
  assert.ok(afterTouchdown);
  afterTouchdown.q.forEach((value, joint) => close(value, canonical[joint]));
  assert.equal(afterTouchdown.valid, true);
  assert.ok(!afterTouchdown.unavailable.includes('joint-limit'));
});

for (const mismatch of ['height', 'x']) {
  test(`audit checks observed foot ${mismatch} when scalar contact fields claim an exchanged foot`, () => {
    const touchdown = 0.45;
    const times = Array.from({ length: 31 }, (_, index) => 0.01 + 0.03 * index);
    const run = mismatch === 'height'
      ? runFromJointTrajectory(times, (t) => [3.05 + 0.2 * t, 1], [{ t: touchdown, type: 'touchdown' }])
      : runWithTouchdownIdentity(times, (t) => [3.05 + 0.2 * t, 1], touchdown);
    for (const sample of run.samples.filter((entry) => entry.t >= touchdown)) {
      sample.phase = 'capture';
      sample.stanceFoot = sample.swingFoot;
      sample.foot = {
        x: sample.swingFoot - (mismatch === 'x' ? 0.01 : 0),
        z: sample.swingHeight - (mismatch === 'height' ? 0.01 : 0)
      };
      sample.swingHeight = 0;
    }
    const observed = run.samples.find((sample) => Math.abs(sample.t - 0.46) < 1e-12);
    const canonical = inverseKinematics(observed.foot.x - observed.x, observed.foot.z - observed.z, DEFAULT_PARAMS);
    assert.ok(canonical[0] < 0, 'fixture must expose erroneous carry-over by a full turn');
    const audit = auditRun(run, { params: { ...DEFAULT_PARAMS, includeMotorInertia: false } });
    const afterTouchdown = audit.samples.find((sample) => Math.abs(sample.t - 0.46) < 1e-12);
    assert.ok(afterTouchdown);
    afterTouchdown.q.forEach((value, joint) => close(value, canonical[joint]));
    assert.equal(afterTouchdown.valid, true);
    assert.ok(!afterTouchdown.unavailable.includes('joint-limit'));
  });
}

test('zero available torque with nonzero demand makes the maximum explicitly unbounded', () => {
  const times = [0, 0.1, 0.2, 0.3, 0.4];
  const trajectory = (t) => [0.2 + 3 * t, 1];
  const audit = auditRun(
    runFromJointTrajectory(times, trajectory),
    {
      params: {
        ...DEFAULT_PARAMS,
        gearRatio: 12,
        motorNoLoadSpeed: 20,
        includeMotorInertia: false
      }
    }
  );
  const middle = audit.samples.find((sample) => sample.t === 0.2);

  assert.ok(middle && middle.valid);
  assert.equal(middle.torqueAvailable[0], 0);
  assert.ok(Math.abs(middle.tau[0]) > 1e-6);
  assert.equal(middle.utilization[0], null);
  assert.ok(middle.unboundedUtilizationJoints.includes(0));
  assert.equal(audit.summary.maxUtilization, null);
  assert.equal(audit.summary.maxUtilizationStatus, 'unbounded');
  assert.ok(audit.summary.unboundedUtilizationCount > 0);
  assert.match(audit.summary.maxUtilizationReason, /nonzero torque demand.*zero available torque/i);
  const json = JSON.parse(JSON.stringify(audit));
  assert.equal(json.summary.maxUtilization, null);
  assert.equal(json.summary.maxUtilizationStatus, 'unbounded');
});
