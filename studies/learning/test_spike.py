"""Numerical and leakage checks for the disposable learning experiment."""
import math
import unittest
import numpy as np
import main as spike


class SpikeTests(unittest.TestCase):
    def test_exact_lip_transition_and_constant_force(self):
        self.assertTrue(hasattr(spike, 'lip_step'), 'LIP transition not implemented')
        omega = np.array([4.0, 5.0])
        x, v = np.array([0.02, -0.01]), np.array([0.1, 0.0])
        cop, accel, dt = np.array([0.03, 0.0]), np.array([0.0, 0.5]), 0.01
        xn, vn = spike.lip_step(x, v, cop, accel, omega, dt)
        c, s = np.cosh(omega * dt), np.sinh(omega * dt)
        equilibrium = cop - accel / omega**2
        np.testing.assert_allclose(xn, equilibrium + (x-equilibrium)*c + v*s/omega, atol=1e-14)
        np.testing.assert_allclose(vn, (x-equilibrium)*omega*s + v*c, atol=1e-14)

    def test_closed_loop_zero_input_and_signed_replay(self):
        self.assertTrue(hasattr(spike, 'simulate'), 'Rollout not implemented')
        row = np.array([[12.0, 0.65, 0.08, 8.0, 0.025, 0.4, 0.03, 0.7, 0.08, 0.0]])
        zero = spike.simulate(row, np.array([0.0]))
        self.assertTrue(zero['recover'][0])
        self.assertEqual(float(zero['final_x'][0]), 0.0)
        plus = spike.simulate(row, np.array([0.5]))
        minus = spike.simulate(row, np.array([-0.5]))
        self.assertEqual(bool(plus['recover'][0]), bool(minus['recover'][0]))
        np.testing.assert_allclose(plus['final_x'], -minus['final_x'], atol=1e-13)
        self.assertLessEqual(float(plus['peak_cop'][0]), 8.0 / (12.0 * 9.81) + 1e-12)
        np.testing.assert_array_equal(plus['final_x'], spike.simulate(row, np.array([0.5]))['final_x'])

    def test_boundary_bracket_and_pulse_normalization(self):
        self.assertTrue(hasattr(spike, 'critical_impulse'), 'Boundary search not implemented')
        rows = spike.make_split(3, 5, design_seed=11, scenario_seed=12, name='unit')['rows']
        np.testing.assert_allclose(spike.pulse_weights(rows).sum(axis=1)*0.0025, 1.0, atol=1e-12)
        boundary, audit = spike.critical_impulse(rows)
        self.assertTrue(np.all(boundary > 0))
        self.assertTrue(np.all(spike.simulate(rows, boundary*0.9)['recover']))
        self.assertTrue(np.all(~spike.simulate(rows, boundary*1.1)['recover']))
        self.assertEqual(audit['unbracketed'], 0)
        train = spike.make_split(3, 5, design_seed=11, scenario_seed=12, name='unit-train')
        test = spike.make_split(3, 5, design_seed=13, scenario_seed=14, name='unit-test')
        self.assertFalse(set(train['design_id']) & set(test['design_id']))
        self.assertFalse(set(train['scenario_id']) & set(test['scenario_id']))

    def test_training_changes_predictions_and_is_deterministic(self):
        self.assertTrue(hasattr(spike, 'BoundaryModel'), 'Learning model not implemented')
        rows = spike.make_split(8, 6, 21, 22, 'learn-test')['rows']
        truth = spike.ideal_envelope(rows) * 0.7
        model = spike.BoundaryModel('linear', alpha=0.001).fit(rows, truth)
        self.assertLess(float(np.max(np.abs(model.predict(rows)/truth-1))), 1e-7)
        second = spike.BoundaryModel('linear', alpha=0.001).fit(rows, truth)
        np.testing.assert_array_equal(model.predict(rows), second.predict(rows))
        changed = spike.BoundaryModel('linear', alpha=0.001).fit(rows, truth*0.5)
        np.testing.assert_allclose(changed.predict(rows), model.predict(rows)*0.5, rtol=1e-10)

    def test_metrics_detect_false_safe_and_calibration_is_separate(self):
        self.assertTrue(hasattr(spike, 'boundary_metrics'), 'Evaluation not implemented')
        truth = np.array([1.0, 2.0, 3.0])
        metrics = spike.boundary_metrics(truth, np.array([2.0, 2.0, 3.0]), truth)
        self.assertEqual(metrics['overestimate_gt_5pct_count'], 1)
        self.assertAlmostEqual(metrics['mean_abs_pct_error'], 100.0/3.0)
        self.assertAlmostEqual(spike.group_quantile(np.array([0.1, 0.2, 0.3]), 0.9), 0.3)

    def test_strict_gate_refuses_unseen_shape_and_raw_design_range(self):
        import followup
        rows = spike.make_split(12, 9, 31, 32, 'gate-train')['rows']
        model = spike.BoundaryModel('quadratic', 0.01).fit(rows, spike.ideal_envelope(rows)*0.7)
        self.assertTrue(np.all(followup.supported(model, rows, rows)))
        unseen = rows.copy()
        unseen[:, 9] = 3
        self.assertFalse(np.any(followup.supported(model, rows, unseen)))
        unseen = rows.copy()
        unseen[:, 1] = 1.2
        self.assertFalse(np.any(followup.supported(model, rows, unseen)))


if __name__ == '__main__':
    unittest.main()
