"""Fail closed unless all and only the selected platform gates passed."""
import json
import os
import sys

PRODUCTS = ('landing', 'wedding', 'cash', 'order', 'booking', 'operations')
STATEFUL = ('wedding', 'cash', 'order', 'booking')


def verify(results):
    scope = results['scope']
    if scope['result'] != 'success':
        raise ValueError('Change detection failed.')
    selected = dict(scope['outputs'])
    hardened = json.loads(selected.pop('hardened'))
    if set(selected) != set(PRODUCTS) or any(v not in ('true', 'false') for v in selected.values()):
        raise ValueError('Gate selection is incomplete.')
    expected = [p for p in STATEFUL if selected[p] == 'true']
    if hardened != expected:
        raise ValueError('Hardened matrix selection is incomplete.')
    required = {p: selected[p] == 'true' for p in PRODUCTS if p != 'wedding'}
    required.update({p: selected['wedding'] == 'true' for p in ('wedding_services', 'wedding_infrastructure', 'wedding_e2e')})
    required['security'] = any(selected[p] == 'true' for p in ('landing', 'wedding', 'cash'))
    required['hardened_runtime'] = bool(expected)
    if set(required) != set(results) - {'scope'}:
        raise ValueError('Gate results are incomplete.')
    failures = []
    for name, enabled in required.items():
        wanted = 'success' if enabled else 'skipped'
        actual = results[name]['result']
        if actual != wanted:
            failures.append(f'{name}: expected {wanted}, got {actual}')
    if failures:
        raise ValueError('\n'.join(failures))


def main():
    try:
        verify(json.loads(os.environ['JOB_RESULTS']))
    except (ValueError, KeyError, TypeError, AttributeError) as exc:
        sys.exit(f'Platform verification failed: {exc}')
    print('All selected verification gates passed.')


if __name__ == '__main__':
    main()
