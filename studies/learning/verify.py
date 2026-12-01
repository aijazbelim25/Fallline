"""Read-back audit of actual saved artifacts and deterministic rerun."""
import csv
import hashlib
import json
from pathlib import Path
import unittest

import numpy as np
import main as s

ROOT = Path(__file__).parent


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def records(path):
    with path.open(newline='', encoding='utf-8') as handle:
        return list(csv.DictReader(handle))


def main():
    a = json.loads((ROOT/'results'/'results.json').read_text(encoding='utf-8'))
    b = json.loads((ROOT/'rerun'/'results.json').read_text(encoding='utf-8'))
    f = json.loads((ROOT/'results'/'followup.json').read_text(encoding='utf-8'))
    matching = {}
    for name in ('dataset.csv', 'predictions.csv'):
        matching[name] = sha(ROOT/'results'/name) == sha(ROOT/'rerun'/name)
        assert matching[name], f'Nonreproducible {name}'
    for section in ('evaluations', 'hyperparameter_selection', 'bootstrap_training_runs', 'numerical_audit',
                    'leakage_audit', 'fitted_scalar_factor', 'calibration'):
        assert a[section] == b[section], f'Nonreproducible {section}'
    data = records(ROOT/'results'/'dataset.csv')
    preds = records(ROOT/'results'/'predictions.csv')
    assert len(data) == a['total_boundary_targets']
    for split, detail in a['splits'].items():
        rows = [r for r in data if r['split'] == split]
        assert len(rows) == detail['n_rows']
        assert len({r['design_id'] for r in rows}) == detail['n_designs']
        assert len({r['scenario_id'] for r in rows}) == detail['n_scenarios']
    for split, evaluation in a['evaluations'].items():
        rows = [r for r in preds if r['split'] == split]
        true = np.array([float(r['true_boundary_Ns']) for r in rows])
        for method, metrics in evaluation['boundary'].items():
            prediction = np.array([float(r[method+'_Ns']) for r in rows])
            recalculated = np.mean(np.abs(prediction/true-1))*100
            assert np.isclose(recalculated, metrics['mean_abs_pct_error'])
        for method, metrics in evaluation['classification'].items():
            predicted = np.array([float(r['probe_impulse_Ns']) <= float(r[method+'_Ns']) for r in rows])
            actual = np.array([r['probe_recovered'] == 'True' for r in rows])
            assert s.classification_metrics(actual, predicted) == metrics
    suite = unittest.defaultTestLoader.discover(str(ROOT), pattern='test_spike.py')
    run = unittest.TextTestRunner(verbosity=2).run(suite)
    assert run.wasSuccessful()
    train = [r for r in data if r['split'] == 'train']
    train_rows = np.array([[float(r[c]) for c in s.COLUMNS] for r in train])
    model = s.BoundaryModel('quadratic', 0.001).fit(train_rows, np.array([float(r['critical_impulse_Ns']) for r in train]))
    diagnostics = {}
    for split in ('train', 'test', 'family_holdout', 'design_ood'):
        rows = [r for r in data if r['split'] == split]
        x = np.array([[float(r[c]) for c in s.COLUMNS] for r in rows])
        features = s.feature_inputs(x)
        z = (features-model.mean)/model.scale
        diagnostics[split] = {'max_abs_standardized_feature': float(np.max(np.abs(z))),
                              'pulse_first_moment_min': float(features[:, 4].min()),
                              'pulse_first_moment_max': float(features[:, 4].max())}
    learned = a['evaluations']['test']['boundary']['quadratic']['mean_abs_pct_error']
    scalar = a['evaluations']['test']['boundary']['fitted_scalar']['mean_abs_pct_error']
    audit = {'status': 'PASS', 'unit_tests_run': run.testsRun,
             'readback_dataset_rows': len(data), 'readback_prediction_rows': len(preds),
             'rerun_csv_byte_identical': matching, 'rerun_metrics_identical': True,
             'independent_split_pairs_checked': len(a['leakage_audit']),
             'computed_summary': {
                 'test_mape_relative_reduction_vs_scalar_pct': (scalar-learned)/scalar*100,
                 'test_mape_improvement_percentage_points': scalar-learned,
                 'training_design_bootstrap_mape_min': min(r['test']['mean_abs_pct_error'] for r in a['bootstrap_training_runs']),
                 'training_design_bootstrap_mape_max': max(r['test']['mean_abs_pct_error'] for r in a['bootstrap_training_runs']),
                 'primary_plus_followup_trajectory_evaluations': a['trajectory_evaluations_total']+f['counterfactual']['oracle_simulator_trajectories'],
                 'primary_plus_rerun_plus_followup_trajectory_evaluations': a['trajectory_evaluations_total']+b['trajectory_evaluations_total']+f['counterfactual']['oracle_simulator_trajectories'],
                 'boundary_targets_train_trajectory_calls': a['splits']['train']['search']['trajectory_calls'],
                 'relative_call_reduction_search_vs_cost_order_pct': (1-f['counterfactual']['aggregate']['learned_guided']['simulation_calls_total']/f['counterfactual']['aggregate']['cost_order']['simulation_calls_total'])*100},
             'diagnostics': diagnostics,
             'current_script_hashes': {p.name: sha(p) for p in ROOT.glob('*.py')},
             'artifact_hashes': {str(p.relative_to(ROOT)): sha(p) for p in (ROOT/'results').glob('*') if p.is_file()}}
    path = ROOT/'verification.json'
    path.write_text(json.dumps(audit, indent=2, allow_nan=False), encoding='utf-8')
    print(json.dumps(audit, indent=2))


if __name__ == '__main__':
    main()
