"""Exploratory follow-up after the first run exposed catastrophic shape OOD.

Does NOT refit the primary model on held-out outcomes. Strict abstention and
verified counterfactual search are evaluated, preserving the original report.
"""
import csv
import itertools
import json
from pathlib import Path
import time

import numpy as np
import main as s


ROOT = Path(__file__).parent


def load_data():
    with (ROOT/'results'/'dataset.csv').open(newline='', encoding='utf-8') as handle:
        records = list(csv.DictReader(handle))
    groups = {}
    for name in {r['split'] for r in records}:
        group = [r for r in records if r['split'] == name]
        groups[name] = {'rows': np.array([[float(r[c]) for c in s.COLUMNS] for r in group]),
                        'target': np.array([float(r['critical_impulse_Ns']) for r in group]),
                        'records': group}
    return groups


def supported(model, train_rows, rows):
    raw = np.all((rows[:, :9] >= train_rows[:, :9].min(axis=0)) &
                 (rows[:, :9] <= train_rows[:, :9].max(axis=0)), axis=1)
    known_shape = np.isin(rows[:, 9].astype(int), np.unique(train_rows[:, 9].astype(int)))
    return raw & known_shape & model.in_domain(rows)


def main():
    groups = load_data()
    report = json.loads((ROOT/'results'/'results.json').read_text(encoding='utf-8'))
    alpha = report['hyperparameter_selection']['quadratic']['selected_alpha']
    train = groups['train']
    model = s.BoundaryModel('quadratic', alpha).fit(train['rows'], train['target'])
    q = report['calibration']['log_radius']
    result = {'status': 'EXPLORATORY_FOLLOWUP_NOT_FRESH_CONFIRMATORY_TEST',
              'no_refitting_on_test': True, 'strict_gate': {}, 'counterfactual': {}}
    for name in ('test', 'family_holdout', 'design_ood'):
        group = groups[name]
        accepted = supported(model, train['rows'], group['rows'])
        pred = model.predict(group['rows'])
        result['strict_gate'][name] = {'accepted': int(accepted.sum()), 'total': len(accepted),
                                       'acceptance_rate': float(accepted.mean()),
                                       'accepted_boundary_mape_pct': float(np.mean(np.abs(pred[accepted]/group['target'][accepted]-1))*100) if np.any(accepted) else None,
                                       'fallback': 'run simulator; abstention is not a predicted failure'}
    # Independent candidate interventions on held-out design/scenario families.
    # Cost is dimensionless, synthetic; not dollars or actuator mass.
    choices = list(itertools.product((1.0, 1.25, 1.5, 2.0), (1.0, 0.75, 0.5), (1.0, 1.5, 2.0)))
    test = groups['test']
    base_indices = np.arange(0, len(test['rows']), 16)[:24]
    case_rows, metadata = [], []
    costs = np.array([(tm-1)+0.6*(1-lm)+0.3*(sm-1) for tm, lm, sm in choices])
    for index in base_indices:
        base = test['rows'][index]
        candidates = np.repeat(base[None, :], len(choices), axis=0)
        for k, (torque_multiplier, lag_multiplier, slew_multiplier) in enumerate(choices):
            candidates[k, 3] *= torque_multiplier
            candidates[k, 4] *= lag_multiplier
            candidates[k, 5] *= slew_multiplier
        push = test['target'][index]*1.15
        case_rows.append(candidates)
        metadata.append({'test_index': int(index), 'push_Ns': float(push),
                         'base_boundary_Ns': float(test['target'][index]),
                         'design_id': test['records'][index]['design_id'],
                         'scenario_id': test['records'][index]['scenario_id']})
    all_rows = np.concatenate(case_rows)
    all_pushes = np.repeat([m['push_Ns'] for m in metadata], len(choices))
    tic = time.perf_counter()
    truth = s.simulate(all_rows, all_pushes)['recover'].reshape(len(case_rows), len(choices))
    oracle_seconds = time.perf_counter()-tic
    pred = model.predict(all_rows).reshape(len(case_rows), len(choices))
    envelope = s.ideal_envelope(all_rows).reshape(len(case_rows), len(choices))
    scalar = envelope*report['fitted_scalar_factor']
    # Fair baseline costs first: a robust nonlearning exhaustive-by-cost search.
    budget = 8
    case_results = []
    for j, meta in enumerate(metadata):
        actual = truth[j]
        oracle_cost = float(np.min(costs[actual])) if np.any(actual) else None
        rankings = {'cost_order': np.argsort(costs, kind='stable'),
                    'analytic_scalar_guided': np.lexsort((costs, scalar[j] < meta['push_Ns'])),
                    'learned_guided': np.lexsort((costs, pred[j] < meta['push_Ns']))}
        outcome = {**meta, 'oracle_minimum_cost': oracle_cost, 'oracle_feasible': bool(np.any(actual)), 'methods': {}}
        for method, ranking in rankings.items():
            winner, calls = None, 0
            for candidate_index in ranking[:budget]:
                calls += 1
                # These are reference simulator labels, not surrogate pseudo-labels.
                if actual[candidate_index]:
                    winner = int(candidate_index)
                    break
            cost = float(costs[winner]) if winner is not None else None
            outcome['methods'][method] = {'verified_success': winner is not None,
                                          'simulation_calls': calls, 'candidate_index': winner,
                                          'cost': cost,
                                          'regret': (cost-oracle_cost) if cost is not None else None,
                                          'globally_minimum_in_grid': bool(cost is not None and np.isclose(cost, oracle_cost))}
        case_results.append(outcome)
    aggregates = {}
    for method in ('cost_order', 'analytic_scalar_guided', 'learned_guided'):
        values = [r['methods'][method] for r in case_results]
        regrets = [v['regret'] for v in values if v['regret'] is not None]
        aggregates[method] = {'verified_successes': sum(v['verified_success'] for v in values),
                               'simulation_calls_total': sum(v['simulation_calls'] for v in values),
                               'mean_calls_per_case': float(np.mean([v['simulation_calls'] for v in values])),
                               'minimum_grid_cost_found': sum(v['globally_minimum_in_grid'] for v in values),
                               'mean_regret_when_successful': float(np.mean(regrets)) if regrets else None}
    result['counterfactual'] = {'cases': len(case_results), 'candidates_per_case': len(choices),
                                'verification_budget_per_case': budget,
                                'oracle_simulator_trajectories': len(all_rows),
                                'oracle_batch_seconds': oracle_seconds,
                                'oracle_feasible_cases': sum(r['oracle_feasible'] for r in case_results),
                                'synthetic_cost': '(torque_multiplier-1)+0.6*(1-lag_multiplier)+0.3*(slew_multiplier-1)',
                                'note': 'All returned successes verified by simulation. Ranking alone is not a recovery claim. Candidate OOD not filtered: search proposals are always verified. No production optimizer/API.',
                                'choices': choices, 'aggregate': aggregates, 'case_results': case_results}
    # Verify CSV cardinality and actual saved first run before claiming reproducibility.
    assert len(train['rows']) == report['splits']['train']['n_rows']
    assert all(v['methods'][m]['candidate_index'] is None or
               truth[j, v['methods'][m]['candidate_index']]
               for j, v in enumerate(case_results) for m in aggregates)
    path = ROOT/'results'/'followup.json'
    path.write_text(json.dumps(result, indent=2, allow_nan=False), encoding='utf-8')
    print(json.dumps({'strict_gate': result['strict_gate'],
                      'counterfactual': {k:v for k,v in result['counterfactual'].items() if k not in ('case_results', 'choices')}}, indent=2))


if __name__ == '__main__':
    main()
