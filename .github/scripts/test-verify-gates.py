"""Regression tests for the final fail-closed CI verdict."""
import importlib.util
import itertools
import json
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location('verify_gates', Path(__file__).with_name('verify-gates.py'))
gates = importlib.util.module_from_spec(spec)
spec.loader.exec_module(gates)


class VerdictTests(unittest.TestCase):
    def fixture(self, enabled):
        selected = {p: str(p in enabled).lower() for p in gates.PRODUCTS}
        matrix = [p for p in gates.STATEFUL if p in enabled]
        selected['hardened'] = json.dumps(matrix)
        jobs = {p: p in enabled for p in gates.PRODUCTS if p != 'wedding'}
        jobs.update({p: 'wedding' in enabled for p in ('wedding_services', 'wedding_infrastructure', 'wedding_e2e')})
        jobs['security'] = bool(set(enabled) & {'landing', 'wedding', 'cash'})
        jobs['hardened_runtime'] = bool(matrix)
        results = {name: {'result': 'success' if run else 'skipped'} for name, run in jobs.items()}
        results['scope'] = {'result': 'success', 'outputs': selected}
        return results

    def test_all_selection_combinations(self):
        for flags in itertools.product((False, True), repeat=len(gates.PRODUCTS)):
            enabled = [p for p, flag in zip(gates.PRODUCTS, flags) if flag]
            with self.subTest(enabled=enabled):
                gates.verify(self.fixture(enabled))

    def test_all_required_jobs_fail_closed(self):
        for name in self.fixture(gates.PRODUCTS):
            for state in ('failure', 'cancelled', 'skipped'):
                with self.subTest(name=name, state=state):
                    results = self.fixture(gates.PRODUCTS)
                    results[name]['result'] = state
                    with self.assertRaises(ValueError):
                        gates.verify(results)

    def test_wrong_or_missing_selection_or_job(self):
        results = self.fixture({'cash'})
        results['scope']['outputs']['hardened'] = '[]'
        with self.assertRaises(ValueError):
            gates.verify(results)
        results = self.fixture({'cash'})
        del results['scope']['outputs']['cash']
        with self.assertRaises(ValueError):
            gates.verify(results)
        results = self.fixture({'cash'})
        del results['cash']
        with self.assertRaises(ValueError):
            gates.verify(results)
        results = self.fixture({'cash'})
        results['order']['result'] = 'success'
        with self.assertRaises(ValueError):
            gates.verify(results)
        results = self.fixture({'cash'})
        results['unexpected'] = {'result': 'success'}
        with self.assertRaises(ValueError):
            gates.verify(results)


if __name__ == '__main__':
    unittest.main()
