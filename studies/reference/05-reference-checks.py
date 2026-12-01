"""Audit-only analytical reference checks; NOT tests of FALLLINE or a robot.

Run: python3 F:/hermes/cache/scratch/flagship-research/05-reference-checks.py
All numbers are illustrative, not measurements or manufacturer specifications.
"""
import math
import unittest


class AuditReferenceChecks(unittest.TestCase):
    m = 30.0
    h = 0.8
    g = 9.81
    b = 0.08

    @property
    def w(self):
        return math.sqrt(self.g / self.h)

    def test_exact_fixed_cop_reference(self):
        x0, v0, p, t = 0.1, 0.2, 0.02, 0.3
        c, s = math.cosh(self.w*t), math.sinh(self.w*t)
        x = p + (x0-p)*c + v0/self.w*s
        v = self.w*(x0-p)*s + v0*c
        self.assertAlmostEqual(x, 0.2200187903470961, places=12)
        self.assertAlmostEqual(v, 0.6723928695205764, places=12)

    def test_exact_flow_against_independent_rk4(self):
        x, v, p, dt = 0.1, 0.2, 0.02, 0.001
        for _ in range(300):
            a1, b1 = v, self.w**2*(x-p)
            a2, b2 = v+dt*b1/2, self.w**2*(x+dt*a1/2-p)
            a3, b3 = v+dt*b2/2, self.w**2*(x+dt*a2/2-p)
            a4, b4 = v+dt*b3, self.w**2*(x+dt*a3-p)
            x += dt*(a1+2*a2+2*a3+a4)/6
            v += dt*(b1+2*b2+2*b3+b4)/6
        self.assertAlmostEqual(x, 0.2200187903470961, places=10)
        self.assertAlmostEqual(v, 0.6723928695205764, places=10)

    def test_capture_cop_selects_stable_mode(self):
        x0, v0, t = 0.1, 0.2, 0.6
        p = x0 + v0/self.w
        x = p + (x0-p)*math.cosh(self.w*t) + v0/self.w*math.sinh(self.w*t)
        v = self.w*(x0-p)*math.sinh(self.w*t) + v0*math.cosh(self.w*t)
        self.assertAlmostEqual(x+v/self.w, p, places=12)
        self.assertAlmostEqual(x-p, (x0-p)*math.exp(-self.w*t), places=12)

    def test_impulse_and_ideal_no_step_bound(self):
        impulse = 6.0
        self.assertAlmostEqual(impulse/self.m, 0.2, places=12)
        self.assertAlmostEqual(impulse/(self.m*self.w), 0.05711372491708258, places=12)
        self.assertAlmostEqual(self.m*self.w*self.b, 8.404284621548701, places=12)

    def test_ideal_latency_consumes_capture_margin(self):
        retained = math.exp(-self.w*0.1)
        bound = self.m*self.w*self.b*retained
        self.assertAlmostEqual(retained, 0.704562295873847, places=12)
        self.assertAlmostEqual(bound, 5.921342068135618, places=12)
        self.assertLess(bound, 6.0)

    def test_equal_impulses_at_different_times_are_not_equivalent(self):
        impulse, duration, observation = 6.0, 0.1, 0.5
        force = impulse/duration
        gain = force/(self.m*self.w**2)*math.expm1(self.w*duration)
        early = gain*math.exp(self.w*(observation-duration))
        late = gain*math.exp(self.w*(observation-0.3-duration))
        self.assertAlmostEqual(early, 0.2775363691612387, places=12)
        self.assertAlmostEqual(late, 0.09706845069960958, places=12)
        self.assertAlmostEqual(early/late, math.exp(self.w*0.3), places=12)

    def test_landing_delay_can_exceed_point_foot_reach(self):
        xi0, reach = 0.25/self.w, 0.18
        earlier, later = xi0*math.exp(self.w*0.25), xi0*math.exp(self.w*0.35)
        self.assertAlmostEqual(earlier, 0.1713373328781115, places=12)
        self.assertAlmostEqual(later, 0.24318265947740944, places=12)
        self.assertLess(earlier, reach)
        self.assertGreater(later, reach)

    def test_capture_inside_support_does_not_certify_friction(self):
        x, v, mu = 0.5, -0.5*self.w, 0.3
        xi = x+v/self.w
        minimum_required_mu = (x-self.b)/self.h
        self.assertAlmostEqual(xi, 0.0, places=12)
        self.assertLessEqual(abs(xi), self.b)
        self.assertAlmostEqual(minimum_required_mu, 0.525, places=12)
        self.assertGreater(minimum_required_mu, mu)

    def test_more_gearing_can_reduce_torque_at_required_speed(self):
        eta, stall, no_load, joint_speed = 0.85, 2.0, 100.0, 5.0
        values = {
            n: eta*n*stall*max(0.0, 1.0-n*joint_speed/no_load)
            for n in (5, 10, 15, 20)
        }
        self.assertAlmostEqual(values[5], 6.375, places=12)
        self.assertAlmostEqual(values[10], 8.5, places=12)
        self.assertAlmostEqual(values[15], 6.375, places=12)
        self.assertAlmostEqual(values[20], 0.0, places=12)
        self.assertGreater(eta*20*stall, eta*10*stall)
        self.assertLess(values[20], values[10])

    def test_reflected_rotor_inertia_is_quadratic_in_gearing(self):
        rotor_inertia = 0.0002
        lower = 10**2*rotor_inertia
        higher = 20**2*rotor_inertia
        self.assertAlmostEqual(lower, 0.02, places=12)
        self.assertAlmostEqual(higher, 0.08, places=12)
        self.assertAlmostEqual(higher/lower, 4.0, places=12)

    def test_zero_false_safe_observations_do_not_prove_safety(self):
        # Exact one-sided binomial upper bound only under independent episodes.
        upper = 1.0 - 0.05**(1.0/300)
        self.assertAlmostEqual(upper, 0.00993608194445772, places=12)
        self.assertGreater(upper, 0.0)
        self.assertLess(upper, 0.01)


if __name__ == '__main__':
    unittest.main(verbosity=2)
