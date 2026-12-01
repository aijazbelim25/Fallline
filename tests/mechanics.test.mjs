import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_PARAMS,
  inverseKinematics,
  forwardKinematics,
  inverseDynamics,
  auditRun
} from '../src/mechanics/two-link.mjs';

const close = (a, b, tolerance = 1e-10) => assert.ok(Math.abs(a - b) <= tolerance, `${a} != ${b}`);

test('two-link FK and both IK knee branches round-trip reachable points', () => {
  const q = [0.41, 0.83];
  const foot = forwardKinematics(q, DEFAULT_PARAMS);
  for (const kneeBranch of ['positive', 'negative']) {
    const solved = inverseKinematics(foot.x, foot.z, { ...DEFAULT_PARAMS, kneeBranch });
    const returned = forwardKinematics(solved, DEFAULT_PARAMS);
    close(returned.x, foot.x);
    close(returned.z, foot.z);
    assert.equal(Math.sign(solved[1]), kneeBranch === 'positive' ? 1 : -1);
  }
});

test('IK rejects unreachable targets rather than clamping to full extension', () => {
  assert.throws(() => inverseKinematics(10, 0, DEFAULT_PARAMS), /unreachable/i);
});

test('IK keeps the selected branch continuous along a reachable target path', () => {
  const solved = [];
  for (let i = 0; i <= 20; i += 1) {
    const q = [1.2 + 0.01 * i, 0.75 + 0.002 * i];
    const foot = forwardKinematics(q, DEFAULT_PARAMS);
    solved.push(inverseKinematics(foot.x, foot.z, { ...DEFAULT_PARAMS, kneeBranch: 'positive' }));
  }
  for (let i = 1; i < solved.length; i += 1) {
    assert.ok(Math.abs(solved[i][0] - solved[i - 1][0]) < 0.02);
    assert.ok(Math.abs(solved[i][1] - solved[i - 1][1]) < 0.01);
  }
});

test('inverse dynamics reports the expected static gravity torques', () => {
  const p = { ...DEFAULT_PARAMS, includeMotorInertia: false };
  const q = [0.4, -0.7];
  const result = inverseDynamics(q, [0, 0], [0, 0], p);
  const q12 = q[0] + q[1];
  const expected = [
    p.gravity * ((p.m1 * p.com1 + p.m2 * p.l1) * Math.cos(q[0]) + p.m2 * p.com2 * Math.cos(q12)),
    p.gravity * p.m2 * p.com2 * Math.cos(q12)
  ];
  close(result.tau[0], expected[0]);
  close(result.tau[1], expected[1]);
});

test('mass matrix is symmetric positive definite and zero-gravity loads are inertial', () => {
  const p = { ...DEFAULT_PARAMS, gravity: 0, includeMotorInertia: false };
  const result = inverseDynamics([0.2, -0.8], [0, 0], [1, -0.5], p);
  const M = result.massMatrix;
  close(M[0][1], M[1][0]);
  assert.ok(M[0][0] > 0 && M[1][1] > 0);
  assert.ok(M[0][0] * M[1][1] - M[0][1] ** 2 > 0);
  close(result.gravity[0], 0);
  close(result.gravity[1], 0);
  close(result.tau[0], M[0][0] - 0.5 * M[0][1]);
  close(result.tau[1], M[1][0] - 0.5 * M[1][1]);
});

test('Coriolis term agrees with a finite-difference kinetic-energy derivative', () => {
  const p = { ...DEFAULT_PARAMS, gravity: 0, includeMotorInertia: false };
  const q = [0.7, -0.5];
  const qd = [0.8, -0.35];
  const result = inverseDynamics(q, qd, [0, 0], p);
  const kinetic = (position) => {
    const M = inverseDynamics(position, [0, 0], [0, 0], p).massMatrix;
    return 0.5 * qd.reduce((sum, value, i) => sum + value * (M[i][0] * qd[0] + M[i][1] * qd[1]), 0);
  };
  const h = 1e-6;
  const derivative = (kinetic([q[0] + h * qd[0], q[1] + h * qd[1]]) - kinetic([q[0] - h * qd[0], q[1] - h * qd[1]])) / (2 * h);
  const coriolisPower = qd[0] * result.coriolis[0] + qd[1] * result.coriolis[1];
  close(coriolisPower, derivative, 1e-8);
});

test('moving-base acceleration contributes the Jacobian-transposed inertial load', () => {
  const p = { ...DEFAULT_PARAMS, gravity: 0, includeMotorInertia: false };
  const stationary = inverseDynamics([Math.PI / 2, 0], [0, 0], [0, 0], p);
  const moving = inverseDynamics([Math.PI / 2, 0], [0, 0], [0, 0], p, { x: 1, z: 0 });
  assert.ok(moving.tau[0] < stationary.tau[0] - 0.1);
  assert.ok(moving.tau[1] < stationary.tau[1] - 0.01);
  close(moving.tau[0] - stationary.tau[0], moving.base[0]);
  close(moving.tau[1] - stationary.tau[1], moving.base[1]);
});

function analyticRun(count = 21, withTouchdown = false) {
  const samples = [];
  for (let i = 0; i < count; i += 1) {
    const t = i / (count - 1);
    const q = [0.58 + 0.12 * t, 0.92 + 0.08 * t];
    const base = { x: 0.03 * t * t, z: DEFAULT_PARAMS.hipHeight };
    const relative = forwardKinematics(q, DEFAULT_PARAMS);
    const phase = withTouchdown && i >= Math.floor(count / 2) ? 'capture' : 'swing';
    samples.push({
      t,
      x: base.x,
      z: base.z,
      swingFoot: relative.x + base.x + (phase === 'capture' ? 0.1 : 0),
      swingHeight: relative.z + base.z,
      phase,
      motorUtilization: 0.2,
      fx: 1,
      fz: 20,
      cop: 0,
      stanceFoot: 0
    });
  }
  return { config: { height: DEFAULT_PARAMS.hipHeight }, samples, events: withTouchdown ? [{ t: 0.5, type: 'touchdown' }] : [] };
}

test('auditRun uses the real trace, differentiates with moving-base acceleration, and reports disagreement', () => {
  const run = analyticRun();
  const audit = auditRun(run, { params: { ...DEFAULT_PARAMS, includeMotorInertia: false } });
  assert.equal(audit.model.fidelity, 'independent prescribed-trajectory inverse-dynamics screen');
  assert.equal(audit.samples.length, run.samples.length);
  assert.ok(audit.samples.every((sample) => sample.foot && sample.base));
  assert.ok(audit.samples.some((sample) => Number.isFinite(sample.baseAcceleration.x) && Math.abs(sample.baseAcceleration.x - 0.06) < 1e-6));
  assert.ok(audit.samples.slice(2, -2).some((sample) => sample.valid && sample.tau));
  const center = audit.samples[10];
  close(center.qd[0], 0.12, 1e-8);
  close(center.qd[1], 0.08, 1e-8);
  close(center.qdd[0], 0, 1e-7);
  close(center.qdd[1], 0, 1e-7);
  assert.equal(audit.summary.modelDisagreement.reducedOrderPeakUtilization, 0.2);
  assert.ok(audit.assumptions.exclusions.some((item) => /full-body/i.test(item)));
});

test('auditRun does not differentiate across touchdown and preserves unavailable singular samples', () => {
  const run = analyticRun(21, true);
  const audit = auditRun(run, { params: { ...DEFAULT_PARAMS, includeMotorInertia: false } });
  const touchdown = audit.samples.findIndex((sample) => sample.touchdown);
  assert.ok(touchdown > 2 && touchdown < audit.samples.length - 3);
  close(audit.samples[touchdown - 1].qd[0], 0.12, 1e-8);
  assert.ok(Math.abs(audit.samples[touchdown].qd[0]) < 1);
  assert.ok(audit.samples[touchdown].unavailable.includes('event-boundary-derivative-unavailable') === false);

  const betweenSamples = analyticRun(21, false);
  betweenSamples.events = [{ t: 0.525, type: 'touchdown' }];
  for (let i = 11; i < betweenSamples.samples.length; i += 1) betweenSamples.samples[i].swingFoot += 0.1;
  const eventAware = auditRun(betweenSamples, { params: { ...DEFAULT_PARAMS, includeMotorInertia: false } });
  close(eventAware.samples[10].qd[0], 0.12, 1e-8);
  assert.ok(Math.abs(eventAware.samples[11].qd[0]) < 1);

  const singularRun = {
    samples: [{ t: 0, x: 0, z: DEFAULT_PARAMS.hipHeight, swingFoot: DEFAULT_PARAMS.l1 + DEFAULT_PARAMS.l2, swingHeight: DEFAULT_PARAMS.hipHeight }]
  };
  const singular = auditRun(singularRun, { params: { ...DEFAULT_PARAMS, includeMotorInertia: false } });
  assert.equal(singular.summary.singularCount, 1);
  assert.ok(singular.samples[0].unavailable.includes('singular-configuration'));
  assert.equal(singular.samples[0].valid, false);
});

test('auditRun derivatives converge under trajectory sample refinement', () => {
  const coarse = auditRun(analyticRun(11), { params: { ...DEFAULT_PARAMS, includeMotorInertia: false } });
  const fine = auditRun(analyticRun(101), { params: { ...DEFAULT_PARAMS, includeMotorInertia: false } });
  const coarseCenter = coarse.samples[5];
  const fineCenter = fine.samples[50];
  close(coarseCenter.qd[0], fineCenter.qd[0], 1e-8);
  close(coarseCenter.qd[1], fineCenter.qd[1], 1e-8);
  close(coarseCenter.qdd[0], fineCenter.qdd[0], 1e-7);
  close(coarseCenter.qdd[1], fineCenter.qdd[1], 1e-7);
});

test('auditRun marks a missing sampled foot height unavailable instead of assuming ground contact', () => {
  const result = auditRun({ samples: [{ t: 0, x: 0, swingFoot: 0.2 }] });
  assert.equal(result.samples[0].foot.z, null);
  assert.ok(result.samples[0].unavailable.includes('trajectory-unavailable'));
});

test('auditRun can optionally report the declared massless-link stance contact-load proxy', () => {
  const audit = auditRun(analyticRun(), {
    evaluateStance: true,
    stanceParams: {
      hip: { x: 0, z: DEFAULT_PARAMS.hipHeight },
      ankle: { x: 0, z: 0 },
      ankleTorque: 100,
      kneeTorque: 100,
      kneeBranch: 'positive'
    },
    params: { ...DEFAULT_PARAMS, includeMotorInertia: false }
  });
  assert.ok(audit.samples.some((sample) => sample.stance?.evaluated));
  assert.match(audit.samples.find((sample) => sample.stance?.evaluated).stance.disclaimer, /massless-link/i);
  assert.match(audit.assumptions.stance, /massless-link/i);
});

test('auditRun bounds dense traces to the declared compact sample budget', () => {
  const audit = auditRun(analyticRun(301), { maxSamples: 101 });
  assert.ok(audit.samples.length <= 101);
  assert.equal(audit.limits.maxSamples, 101);
});

