"""Bounded local feasibility runner; writes metrics/data, never model weights.

Run: py -3.12 run_experiment.py --out results
Requires existing NumPy only. CPU, deterministic split/selection seeds.
The target is THIS frozen controller's finite-horizon basin, not viability.
"""
import argparse
import csv
import hashlib
import json
import platform
from pathlib import Path
import subprocess
import sys
import time

import numpy as np
import main as s


def checksum(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def write_csv(path, fieldnames, rows):
    with Path(path).open('w', newline='', encoding='utf-8') as handle:
        writer = csv.DictWriter(handle, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(rows)


def run(out):
    out = Path(out)
    out.mkdir(parents=True, exist_ok=True)
    start = time.perf_counter()
    specs = [
        ('train', 64, 12, 101, 201, False, False),
        ('validation', 16, 12, 102, 202, False, False),
        ('calibration', 24, 12, 103, 203, False, False),
        ('test', 32, 12, 104, 204, False, False),
        ('family_holdout', 32, 8, 105, 205, True, False),
        ('design_ood', 32, 12, 106, 206, False, True),
    ]
    splits = {}
    trajectory_count = 0
    for name, nd, ns, ds, ss, family, ood in specs:
        split = s.make_split(nd, ns, ds, ss, name, family, ood)
        split['envelope'] = s.ideal_envelope(split['rows'])
        tic = time.perf_counter()
        split['target'], split['search'] = s.critical_impulse(split['rows'])
        split['generation_seconds'] = time.perf_counter()-tic
        trajectory_count += split['search']['trajectory_calls']
        splits[name] = split
        print(f"generated {name}: {len(split['rows'])} boundaries in {split['generation_seconds']:.3f}s", flush=True)
    # Stronger than row split: both continuous numeric design/scenario tuples and IDs disjoint.
    leakage = []
    names = list(splits)
    for i, first in enumerate(names):
        for second in names[i+1:]:
            a, b = splits[first], splits[second]
            design_overlap = set(map(tuple, a['rows'][:, :8])) & set(map(tuple, b['rows'][:, :8]))
            scenario_overlap = set(map(tuple, a['rows'][:, 8:])) & set(map(tuple, b['rows'][:, 8:]))
            ids_overlap = set(a['design_id']) & set(b['design_id'])
            scenario_ids_overlap = set(a['scenario_id']) & set(b['scenario_id'])
            assert not design_overlap and not scenario_overlap and not ids_overlap and not scenario_ids_overlap
            leakage.append({'a': first, 'b': second, 'numeric_design_overlap': len(design_overlap),
                            'numeric_scenario_overlap': len(scenario_overlap)})
    train, val, cal = (splits[k] for k in ('train', 'validation', 'calibration'))
    baseline_factor = float(np.exp(np.mean(np.log(train['target']/train['envelope']))))
    candidates, selected = {}, {}
    for kind in ('linear', 'quadratic', 'raw_quadratic', 'no_actuator'):
        trials = []
        for alpha in (0.00001, 0.001, 0.1, 1.0):
            model = s.BoundaryModel(kind, alpha).fit(train['rows'], train['target'])
            predicted = model.predict(val['rows'])
            error = float(np.mean(np.abs(predicted/val['target']-1)))
            trials.append({'alpha': alpha, 'validation_mape_pct': error*100})
        winner = min(trials, key=lambda trial: trial['validation_mape_pct'])
        selected[kind] = s.BoundaryModel(kind, winner['alpha']).fit(train['rows'], train['target'])
        candidates[kind] = {'trials': trials, 'selected_alpha': winner['alpha']}
    # Fixed primary family is quadratic physics residual; no test-set model choice.
    primary = selected['quadratic']
    cal_pred = primary.predict(cal['rows'])
    group_scores = np.max(np.abs(np.log(cal_pred/cal['target'])).reshape(cal['n_designs'], -1), axis=1)
    q = s.group_quantile(group_scores)
    # Bootstrap train-design groups for sensitivity, not probability estimates.
    boot_predictions = {name: [] for name in ('test', 'family_holdout', 'design_ood')}
    boot_metrics = []
    for seed in (301, 302, 303, 304, 305):
        rng = np.random.default_rng(seed)
        di = rng.integers(0, train['n_designs'], train['n_designs'])
        indices = (di[:, None]*train['n_scenarios']+np.arange(train['n_scenarios'])[None, :]).ravel()
        model = s.BoundaryModel('quadratic', primary.alpha).fit(train['rows'][indices], train['target'][indices])
        metrics = {'seed': seed}
        for name in boot_predictions:
            split = splits[name]
            pred = model.predict(split['rows'])
            boot_predictions[name].append(pred)
            metrics[name] = s.boundary_metrics(split['target'], pred, split['envelope'])
        boot_metrics.append(metrics)
    dataset_rows, prediction_rows = [], []
    evaluations = {}
    for name, split in splits.items():
        for j, row in enumerate(split['rows']):
            dataset_rows.append({'split': name, 'design_id': split['design_id'][j],
                                 'scenario_id': split['scenario_id'][j],
                                 **dict(zip(s.COLUMNS, map(float, row))),
                                 'ideal_envelope_Ns': float(split['envelope'][j]),
                                 'critical_impulse_Ns': float(split['target'][j])})
        if name not in boot_predictions:
            continue
        rows, truth, envelope = split['rows'], split['target'], split['envelope']
        predictions = {'ideal_envelope': envelope, 'fitted_scalar': envelope*baseline_factor,
                       **{kind: model.predict(rows) for kind, model in selected.items()}}
        lower = predictions['quadratic']*np.exp(-q)
        upper = predictions['quadratic']*np.exp(q)
        predictions['quadratic_lower90_empirical'] = lower
        rng = np.random.default_rng(700+names.index(name))
        probes = envelope*rng.uniform(0, 1.3, len(rows))
        outcomes = s.simulate(rows, probes)
        trajectory_count += len(rows)
        evaluation = {'boundary': {}, 'classification': {}}
        for method, predicted in predictions.items():
            evaluation['boundary'][method] = s.boundary_metrics(truth, predicted, envelope)
            evaluation['classification'][method] = s.classification_metrics(outcomes['recover'], probes <= predicted)
        inside = (truth >= lower) & (truth <= upper)
        design_inside = np.all(inside.reshape(split['n_designs'], split['n_scenarios']), axis=1)
        in_domain = primary.in_domain(rows)
        ensemble = np.array(boot_predictions[name])
        evaluation['uncertainty'] = {
            'empirical_nominal_coverage': 0.9, 'log_radius': q,
            'row_coverage': float(inside.mean()), 'all_scenarios_per_design_coverage': float(design_inside.mean()),
            'mean_interval_width_relative_to_truth': float(np.mean((upper-lower)/truth)),
            'feature_box_acceptance': float(in_domain.mean()),
            'accepted_row_coverage': float(inside[in_domain].mean()) if np.any(in_domain) else None,
            'ensemble_mean_coefficient_of_variation': float(np.mean(ensemble.std(axis=0)/ensemble.mean(axis=0))),
            'guarantee': 'None for these doubly clustered design/scenario blocks or design OOD; empirical only.'}
        evaluation['paired_uncertainty'] = s.two_way_bootstrap(truth, predictions['quadratic'], predictions['fitted_scalar'],
                                                             split['n_designs'], split['n_scenarios'])
        evaluation['failure_counts'] = {str(event): int(np.sum(outcomes['first_event'] == event)) for event in range(4)}
        evaluation['target_summary'] = {'min_Ns': float(truth.min()), 'median_Ns': float(np.median(truth)),
                                        'max_Ns': float(truth.max()),
                                        'median_fraction_of_ideal_envelope': float(np.median(truth/envelope))}
        evaluations[name] = evaluation
        for j, row in enumerate(rows):
            prediction_rows.append({'split': name, 'design_id': split['design_id'][j],
                                    'scenario_id': split['scenario_id'][j],
                                    'true_boundary_Ns': float(truth[j]),
                                    **{k+'_Ns': float(v[j]) for k, v in predictions.items()},
                                    'upper90_empirical_Ns': float(upper[j]),
                                    'probe_impulse_Ns': float(probes[j]),
                                    'probe_recovered': bool(outcomes['recover'][j]),
                                    'probe_first_event': int(outcomes['first_event'][j]),
                                    'feature_box_accepted': bool(in_domain[j])})
    # Numerical validation: audit monotonicity and temporal refinement on fixed indices.
    test = splits['test']
    audit_rows = test['rows'][::12][:32]
    audit_envelope = s.ideal_envelope(audit_rows)
    outcomes_grid = []
    for factor in np.linspace(0, 1.5, 17):
        outcomes_grid.append(s.simulate(audit_rows, audit_envelope*factor)['recover'])
        trajectory_count += len(audit_rows)
    outcomes_grid = np.asarray(outcomes_grid)
    nonmonotone = int(np.sum(np.diff(outcomes_grid.astype(int), axis=0) > 0))
    fine, fine_audit = s.critical_impulse(audit_rows, dt=0.00125)
    trajectory_count += fine_audit['trajectory_calls']
    coarse, coarse_audit = s.critical_impulse(audit_rows, dt=0.005)
    trajectory_count += coarse_audit['trajectory_calls']
    nominal = test['target'][::12][:32]
    # Labels should remain finite; search must never hide missing brackets.
    assert all(np.all(np.isfinite(v['target'])) and np.all(v['target'] > 0) for v in splits.values())
    assert nonmonotone == 0
    # Timing on identical batch. Not a hardware-independent browser promise.
    timing_rows = test['rows'][:32]
    timing = {}
    tic = time.perf_counter()
    for _ in range(20):
        primary.predict(timing_rows)
    timing['surrogate_batch32_seconds'] = (time.perf_counter()-tic)/20
    tic = time.perf_counter()
    s.critical_impulse(timing_rows)
    timing['boundary_search_batch32_seconds'] = time.perf_counter()-tic
    trajectory_count += 32*12
    timing['observed_ratio'] = timing['boundary_search_batch32_seconds']/timing['surrogate_batch32_seconds']
    # Ranked errors are evidence, not dropped observations.
    counterexamples = sorted(prediction_rows, key=lambda row: abs(row['quadratic_Ns']/row['true_boundary_Ns']-1), reverse=True)[:12]
    results = {
        'status': 'DISPOSABLE_FEASIBILITY_NOT_PRODUCTION_MODEL',
        'runtime': {'python': sys.version, 'numpy': np.__version__, 'platform': platform.platform(),
                    'device': 'CPU; no torch dependency or installation',
                    'elapsed_seconds': time.perf_counter()-start},
        'physics': {'model': 'ankle-only sagittal constant-height LIP with force pulse and CoP actuator surrogate',
                    'dt_s': 0.0025, 'horizon_s': 2.5, 'controller': 'clip(2*x+2*v/omega, -a, a)',
                    'fall_proxy': 'abs(x)>0.35*height or contact friction exceeded',
                    'recovery': 'no prior proxy failure AND abs(x)<=0.05*a AND abs(v)<=0.05*omega*a at horizon',
                    'boundary_bisection_iterations': 11},
        'splits': {name: {'n_rows': len(split['rows']), 'n_designs': split['n_designs'],
                          'n_scenarios': split['n_scenarios'], 'search': split['search'],
                          'generation_seconds': split['generation_seconds']} for name, split in splits.items()},
        'leakage_audit': leakage, 'fitted_scalar_factor': baseline_factor,
        'hyperparameter_selection': candidates,
        'primary': 'quadratic physics-residual ridge; predeclared, not test-selected',
        'calibration': {'n_design_groups': cal['n_designs'], 'group_scores': group_scores.tolist(),
                         'log_radius': q, 'nominal': 0.9,
                         'limitation': 'group maximum error heuristic; separate shared scenario banks break simple exchangeability'},
        'evaluations': evaluations, 'bootstrap_training_runs': boot_metrics,
        'numerical_audit': {'monotonicity_design_scenarios': len(audit_rows), 'impulse_levels': len(outcomes_grid),
                             'nonmonotone_transitions': nonmonotone,
                             'fine_vs_nominal_median_relative': float(np.median(np.abs(fine/nominal-1))),
                             'fine_vs_nominal_max_relative': float(np.max(np.abs(fine/nominal-1))),
                             'coarse_vs_nominal_max_relative': float(np.max(np.abs(coarse/nominal-1)))},
        'timing': timing, 'trajectory_evaluations_total': trajectory_count,
        'total_boundary_targets': sum(len(split['rows']) for split in splits.values()),
        'worst_counterexamples': counterexamples,
        'source_hashes': {p.name: checksum(p) for p in Path(__file__).parent.glob('*.py')},
        'weights_exported': False}
    write_csv(out/'dataset.csv', list(dataset_rows[0]), dataset_rows)
    write_csv(out/'predictions.csv', list(prediction_rows[0]), prediction_rows)
    results['artifact_hashes'] = {p.name: checksum(p) for p in (out/'dataset.csv', out/'predictions.csv')}
    (out/'results.json').write_text(json.dumps(results, indent=2, allow_nan=False), encoding='utf-8')
    print(json.dumps({'total_boundary_targets': results['total_boundary_targets'],
                      'trajectory_evaluations_total': trajectory_count,
                      'test_mape': {k: v['mean_abs_pct_error'] for k, v in evaluations['test']['boundary'].items()},
                      'family_mape': {k: v['mean_abs_pct_error'] for k, v in evaluations['family_holdout']['boundary'].items()},
                      'ood_mape': {k: v['mean_abs_pct_error'] for k, v in evaluations['design_ood']['boundary'].items()},
                      'timing': timing, 'numerical_audit': results['numerical_audit'],
                      'elapsed_seconds': results['runtime']['elapsed_seconds'], 'results': str(out/'results.json')}, indent=2))
    return results


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--out', type=Path, default=Path(__file__).parent/'results')
    args = parser.parse_args()
    run(args.out)
