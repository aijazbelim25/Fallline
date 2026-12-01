"""Disposable FALLLINE learning feasibility spike; not production physics."""
import numpy as np

G = 9.81
COLUMNS = ('mass_kg', 'height_m', 'half_foot_m', 'torque_Nm', 'lag_s',
           'cop_slew_m_s', 'trigger_latency_s', 'friction', 'duration_s', 'shape')
SHAPES = {0: 'rectangle', 1: 'half_sine', 2: 'symmetric_triangle',
          3: 'front_loaded_triangle', 4: 'separated_double_pulse'}


def pulse_weights(rows, dt=0.0025, horizon=2.5):
    """Discrete midpoint force densities, each integrating to unit impulse."""
    times = (np.arange(round(horizon / dt)) + 0.5) * dt
    u = times[None, :] / rows[:, 8, None]
    inside = (u >= 0) & (u < 1)
    shape = rows[:, 9, None].astype(int)
    values = np.where(shape == 0, 1.0,
             np.where(shape == 1, np.sin(np.pi * np.clip(u, 0, 1)),
             np.where(shape == 2, np.maximum(0, 1-np.abs(2*u-1)),
             np.where(shape == 3, np.maximum(0, 1-u),
                      (((u >= 0.10) & (u < 0.30)) |
                       ((u >= 0.70) & (u < 0.90))).astype(float)))))
    values *= inside
    return values / (values.sum(axis=1, keepdims=True) * dt)


def simulate(rows, impulse, dt=0.0025, horizon=2.5):
    """Frozen ankle-only controller; no stepping or full rigid-body claim.

    xdd = (g/h)*(x-p) + F(t)/m; p_cmd=clip(2*x+2*v/omega, +-a).
    Trigger latency gates response, then CoP has first-order lag and slew cap.
    """
    rows = np.asarray(rows, dtype=float)
    impulse = np.broadcast_to(np.asarray(impulse, dtype=float), (len(rows),))
    mass, height, half_foot, torque, lag, slew, delay, mu = rows[:, :8].T
    omega = np.sqrt(G/height)
    a = np.minimum(half_foot, torque/(mass*G))
    weights = pulse_weights(rows, dt, horizon)
    x = np.zeros(len(rows)); v = x.copy(); p = x.copy()
    peak_cop = x.copy(); peak_mu = x.copy()
    failed = np.zeros(len(rows), dtype=bool)
    first_event = np.zeros(len(rows), dtype=np.int8)
    blend = -np.expm1(-dt/np.maximum(lag, 1e-12))
    c, s = np.cosh(omega*dt), np.sinh(omega*dt)
    for k in range(weights.shape[1]):
        t = (k+0.5)*dt
        command = np.where(t >= delay, np.clip(2*x + 2*v/omega, -a, a), 0.0)
        p_new = p + np.clip((command-p)*blend, -slew*dt, slew*dt)
        p = np.where(failed, p, np.clip(p_new, -a, a))
        acceleration = impulse * weights[:, k] / mass
        equilibrium = p - acceleration/omega**2
        xn = equilibrium + (x-equilibrium)*c + v*s/omega
        vn = (x-equilibrium)*omega*s + v*c
        x = np.where(failed, x, xn); v = np.where(failed, v, vn)
        needed_mu = np.abs(x-p)/height
        peak_cop = np.maximum(peak_cop, np.abs(p))
        peak_mu = np.maximum(peak_mu, needed_mu)
        slip = needed_mu > mu
        excursion = np.abs(x) > 0.35*height
        first_event = np.where(~failed & slip, 1, first_event)
        first_event = np.where(~failed & ~slip & excursion, 2, first_event)
        failed |= slip | excursion
    recovered = (~failed & (np.abs(x) <= 0.05*a) &
                 (np.abs(v) <= 0.05*omega*a))
    first_event = np.where(~failed & ~recovered, 3, first_event)
    return {'recover': recovered, 'first_event': first_event,
            'final_x': x, 'final_v': v, 'peak_cop': peak_cop,
            'peak_required_friction': peak_mu}


def make_split(n_designs, n_scenarios, design_seed, scenario_seed, name,
               family=False, ood=False):
    """Cartesian design/scenario blocks; independent split seeds, never rows."""
    rng = np.random.default_rng(design_seed)
    mass = rng.uniform(5, 35, n_designs)
    height = rng.uniform(0.35, 0.95, n_designs)
    foot = rng.uniform(0.035, 0.12, n_designs)
    torque = mass*G*foot*rng.uniform(0.3, 1.8, n_designs)
    lag = rng.uniform(0.005, 0.08, n_designs)
    slew = rng.uniform(0.10, 1.20, n_designs)
    latency = rng.uniform(0.005, 0.12, n_designs)
    friction = rng.uniform(0.25, 0.9, n_designs)
    if ood:
        height = rng.uniform(0.95, 1.2, n_designs)
        lag = rng.uniform(0.09, 0.16, n_designs)
        slew = rng.uniform(0.05, 0.15, n_designs)
        torque = mass*G*foot*rng.uniform(0.15, 0.6, n_designs)
    designs = np.column_stack((mass, height, foot, torque, lag, slew, latency, friction))
    srng = np.random.default_rng(scenario_seed)
    duration = srng.uniform(0.025, 0.20, n_scenarios)
    shapes = np.arange(n_scenarios) % (2 if family else 3)
    if family:
        shapes += 3
    scenarios = np.column_stack((duration, shapes))
    rows = np.column_stack((np.repeat(designs, n_scenarios, axis=0),
                            np.tile(scenarios, (n_designs, 1))))
    return {'name': name, 'rows': rows,
            'design_id': np.repeat([f'design-{design_seed}-{j}' for j in range(n_designs)], n_scenarios),
            'scenario_id': np.tile([f'scenario-{scenario_seed}-{j}' for j in range(n_scenarios)], n_designs),
            'n_designs': n_designs, 'n_scenarios': n_scenarios}


def ideal_envelope(rows, dt=0.0025, horizon=2.5):
    """Necessary ideal delay-aware capture bound, not the controller's basin."""
    mass, height, half_foot, torque = rows[:, :4].T
    omega = np.sqrt(G/height)
    a = np.minimum(half_foot, torque/(mass*G))
    times = (np.arange(round(horizon/dt))+0.5)*dt
    discounted_pulse = np.sum(pulse_weights(rows, dt, horizon) *
                              np.exp(-omega[:, None]*times), axis=1)*dt
    return mass*omega*a*np.exp(-omega*rows[:, 6])/discounted_pulse


def critical_impulse(rows, dt=0.0025, horizon=2.5, iterations=11):
    """Find a finite-horizon controller recovery boundary, assuming monotonicity."""
    low = np.zeros(len(rows))
    high = ideal_envelope(rows, dt, horizon)*1.5
    high_ok = simulate(rows, high, dt, horizon)['recover']
    calls = len(rows)
    expansions = 0
    for _ in range(4):
        if not np.any(high_ok):
            break
        high[high_ok] *= 2
        high_ok = simulate(rows, high, dt, horizon)['recover']
        calls += len(rows)
        expansions += 1
    if np.any(high_ok):
        raise RuntimeError('Unbracketed boundary; do not fabricate a target')
    for _ in range(iterations):
        mid = (low+high)/2
        ok = simulate(rows, mid, dt, horizon)['recover']
        calls += len(rows)
        low = np.where(ok, mid, low)
        high = np.where(ok, high, mid)
    return (low+high)/2, {'unbracketed': int(high_ok.sum()), 'expansions': expansions,
                         'trajectory_calls': calls,
                         'max_bracket_Ns': float(np.max(high-low)),
                         'max_relative_envelope_bracket': float(np.max((high-low)/ideal_envelope(rows, dt, horizon)))}


def feature_inputs(rows, kind='quadratic'):
    mass, height, foot, torque, lag, slew, latency, mu, duration, shape = rows.T
    omega = np.sqrt(G/height)
    a = np.minimum(foot, torque/(mass*G))
    dt = 0.0025
    times = (np.arange(1000)+0.5)*dt
    weights = pulse_weights(rows)
    u = times[None, :]/duration[:, None]
    mean_u = np.sum(weights*u, axis=1)*dt
    var_u = np.sum(weights*(u-mean_u[:, None])**2, axis=1)*dt
    if kind == 'raw_quadratic':
        return np.column_stack((mass, height, foot, torque, lag, slew, latency,
                                mu, duration, mean_u, var_u))
    features = np.column_stack((np.log(omega*lag+0.01), np.log(slew/(a*omega)),
                                omega*latency, omega*duration, mean_u, var_u,
                                a/height, mu*height/a))
    if kind == 'no_actuator':
        features = features[:, 2:]
    return features


class BoundaryModel:
    """Closed-form ridge learner. Fitted coefficients stay in memory only."""
    def __init__(self, kind='quadratic', alpha=0.01):
        self.kind, self.alpha = kind, alpha

    def _design(self, features):
        z = (features-self.mean)/self.scale
        parts = [np.ones((len(z), 1)), z]
        if self.kind != 'linear':
            ii, jj = np.triu_indices(z.shape[1])
            parts.append(z[:, ii]*z[:, jj])
        return np.column_stack(parts)

    def fit(self, rows, target):
        features = feature_inputs(rows, self.kind)
        self.mean, self.scale = features.mean(axis=0), features.std(axis=0)
        self.scale = np.maximum(self.scale, 1e-10)
        self.minimum, self.maximum = features.min(axis=0), features.max(axis=0)
        design = self._design(features)
        response = np.log(target)
        if self.kind != 'raw_quadratic':
            response -= np.log(ideal_envelope(rows))
        penalty = np.eye(design.shape[1])*self.alpha
        penalty[0, 0] = 0
        self.coefficients = np.linalg.solve(design.T@design/len(rows)+penalty,
                                             design.T@response/len(rows))
        return self

    def predict(self, rows):
        response = self._design(feature_inputs(rows, self.kind))@self.coefficients
        if self.kind != 'raw_quadratic':
            response += np.log(ideal_envelope(rows))
        return np.exp(np.clip(response, -30, 30))

    def in_domain(self, rows):
        features = feature_inputs(rows, self.kind)
        return np.all((features >= self.minimum) & (features <= self.maximum), axis=1)


def boundary_metrics(truth, predicted, envelope):
    relative = predicted/truth-1
    absolute_pct = np.abs(relative)*100
    return {'n': len(truth), 'mean_abs_pct_error': float(absolute_pct.mean()),
            'median_abs_pct_error': float(np.median(absolute_pct)),
            'p95_abs_pct_error': float(np.quantile(absolute_pct, 0.95)),
            'normalized_rmse': float(np.sqrt(np.mean(((predicted-truth)/envelope)**2))),
            'overestimate_gt_5pct_count': int(np.sum(relative > 0.05)),
            'overestimate_gt_5pct_rate': float(np.mean(relative > 0.05)),
            'mean_signed_pct_error': float(relative.mean()*100)}


def group_quantile(scores, coverage=0.9):
    rank = min(len(scores), int(np.ceil((len(scores)+1)*coverage)))
    return float(np.sort(scores)[rank-1])


def classification_metrics(truth, predicted):
    truth, predicted = np.asarray(truth, bool), np.asarray(predicted, bool)
    tp, tn = int(np.sum(truth & predicted)), int(np.sum(~truth & ~predicted))
    fp, fn = int(np.sum(~truth & predicted)), int(np.sum(truth & ~predicted))
    return {'n': len(truth), 'actual_recovered': int(truth.sum()),
            'predicted_recovered': int(predicted.sum()),
            'true_recovered': tp, 'true_failed': tn, 'false_safe': fp, 'false_failed': fn,
            'accuracy': float(np.mean(truth == predicted)),
            'balanced_accuracy': float((tp/max(1, tp+fn)+tn/max(1, tn+fp))/2),
            'false_safe_among_predicted_safe': fp/max(1, tp+fp)}


def two_way_bootstrap(truth, predictions, baseline, n_designs, n_scenarios, seed=908):
    rng = np.random.default_rng(seed)
    loss = np.abs(predictions/truth-1).reshape(n_designs, n_scenarios)*100
    base_loss = np.abs(baseline/truth-1).reshape(n_designs, n_scenarios)*100
    errors, gains = [], []
    for _ in range(1000):
        di = rng.integers(0, n_designs, n_designs)
        sj = rng.integers(0, n_scenarios, n_scenarios)
        selection = np.ix_(di, sj)
        errors.append(float(loss[selection].mean()))
        gains.append(float((base_loss-loss)[selection].mean()))
    return {'mape_95pct_two_way_bootstrap': np.quantile(errors, [0.025, 0.975]).tolist(),
            'paired_mape_improvement_pp_95pct': np.quantile(gains, [0.025, 0.975]).tolist(),
            'resamples': 1000, 'seed': seed}


def lip_step(x, v, cop, external_acceleration, omega, dt):
    """Exact zero-order-hold LIP transition; force and CoP fixed for dt."""
    c, s = np.cosh(omega * dt), np.sinh(omega * dt)
    equilibrium = cop - external_acceleration / omega**2
    return (equilibrium + (x-equilibrium)*c + v*s/omega,
            (x-equilibrium)*omega*s + v*c)
