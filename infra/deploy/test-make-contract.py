"""Exercise every public Make target with isolated dispatch and secret fixtures."""
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[2]
ACTIONS = ('config', 'status', 'verify', 'build', 'deploy', 'update', 'resources', 'restart', 'rollback')
PRODUCTS = ('landing', 'cash', 'order', 'booking', 'kos', 'laundry', 'absen')
SMTP_PREFLIGHT = 'import sys\nassert sys.argv[1:] == ["validate"]\n'


class MakeContract(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.env = {'PATH': os.environ['PATH'], 'HOME': temp.name}
        for path in ('Makefile', 'infra/deploy/product.sh', 'infra/deploy/admin.sh', 'infra/deploy/operator_state.py'):
            dest = self.root / path
            dest.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(ROOT / path, dest)
        (self.root / 'infra/deploy/smtp-config.py').write_text(SMTP_PREFLIGHT)
        (self.root / 'infra/deploy/fresh_deploy.py').write_text('import sys\nprint("platform|" + sys.argv[1])\n')
        for path in ('infra/deploy/landing.sh', 'apps/cash/infra/build.sh'):
            dest = self.root / path
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_text('printf "%s|%s|%s|%s\\n" "$PWD" "${COMPOSE_PROJECT_NAME:-}" "${BASH_SOURCE[0]##*/}" "$*"\n')
        (self.root / 'infra/scanner').mkdir()
        (self.root / 'infra/scanner/manage.sh').write_text('test "$1" = verify\n')
        (self.root / 'apps/landing').mkdir()
        (self.root / 'apps/cash/infra/ops.py').write_text(
            'import os, sys\nprint("|".join((os.getcwd(), os.getenv("COMPOSE_PROJECT_NAME", ""), "ops.py", sys.argv[1])))\n')
        (self.root / 'apps/order/infra').mkdir(parents=True)
        shutil.copyfile(self.root / 'apps/cash/infra/ops.py', self.root / 'apps/order/infra/ops.py')
        (self.root / 'apps/booking/infra').mkdir(parents=True)
        shutil.copyfile(self.root / 'apps/cash/infra/ops.py', self.root / 'apps/booking/infra/ops.py')
        for product in ('kos', 'laundry', 'absen'):
            (self.root / f'apps/{product}/infra').mkdir(parents=True)
            shutil.copyfile(self.root / 'apps/cash/infra/ops.py', self.root / f'apps/{product}/infra/ops.py')
        self.git('init', '-q', '-b', 'main')
        self.git('add', '.')
        self.git('commit', '-qm', 'fixture')
        # Disposable local origin: exercise the real pull without network access.
        remote = self.root.parent / (self.root.name + '-origin.git')
        subprocess.run(['git', 'clone', '-q', '--bare', str(self.root), str(remote)],
                       env=self.env, check=True)
        self.addCleanup(shutil.rmtree, remote)
        self.git('remote', 'add', 'origin', str(remote))

    def git(self, *args):
        return subprocess.check_output(['git', '-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.test', *args], cwd=self.root, env=self.env, text=True).strip()

    def make(self, *args, **env):
        return subprocess.run(['make', '--no-print-directory', *args], cwd=self.root,
                              env=self.env | env, text=True, capture_output=True, timeout=15)

    def test_all_product_dispatch_paths(self):
        for product in PRODUCTS:
            for action in ACTIONS:
                with self.subTest(product=product, action=action):
                    script, forwarded, project = f'{product}.sh', action, product
                    if product in ('order', 'booking', 'kos', 'laundry', 'absen'):
                        project, script = '', 'ops.py'
                    if product == 'cash':
                        project, script = '', 'ops.py'
                        if action == 'build':
                            script, forwarded = 'build.sh', ''
                    result = self.make(action, f'PRODUCT={product}')
                    self.assertEqual(result.returncode, 0, result.stderr)
                    expected = '|'.join((str(self.root / 'apps' / product), project, script, forwarded))
                    if action == 'update':
                        self.assertEqual(result.stdout.strip().splitlines()[-1], expected)
                    else:
                        self.assertEqual(result.stdout.strip(), expected)

    def test_unsafe_state_stops_dispatch_before_build(self):
        for product in ('order', 'booking', 'cash', 'kos', 'laundry', 'absen'):
            with self.subTest(product=product):
                state = self.root / 'apps' / product / '.state'
                state.mkdir(mode=0o700)
                state.chmod(0o777)
                for action in ('build', 'deploy', 'update'):
                    result = self.make(action, f'PRODUCT={product}')
                    self.assertNotEqual(result.returncode, 0)
                    self.assertIn('Preflight state gagal', result.stderr)
                    self.assertNotIn('|', result.stdout)

    def test_update_pulls_before_selected_product(self):
        self.git('commit', '--allow-empty', '-qm', 'remote revision')
        target = self.git('rev-parse', 'HEAD')
        self.git('push', '-q', 'origin', 'main')
        self.git('reset', '--hard', 'HEAD~1')
        result = self.make('update', 'PRODUCT=cash')
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(self.git('rev-parse', 'HEAD'), target)
        self.assertTrue(result.stdout.strip().endswith('|ops.py|update'))

    def test_update_all_pulls_once_and_dispatches_in_order(self):
        self.git('commit', '--allow-empty', '-qm', 'remote revision')
        target = self.git('rev-parse', 'HEAD')
        self.git('push', '-q', 'origin', 'main')
        self.git('reset', '--hard', 'HEAD~1')
        result = self.make('update', 'PRODUCT=all', GIT_TRACE='1')
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(self.git('rev-parse', 'HEAD'), target)
        self.assertEqual(result.stderr.count('built-in: git pull --ff-only origin main'), 1)
        self.assertEqual([line for line in result.stdout.splitlines() if '|' in line], [
            f'{self.root}/apps/landing|landing|landing.sh|update',
            f'{self.root}/apps/order||ops.py|update',
            f'{self.root}/apps/booking||ops.py|update',
            f'{self.root}/apps/cash||ops.py|update',
            f'{self.root}/apps/kos||ops.py|update',
            f'{self.root}/apps/laundry||ops.py|update',
            f'{self.root}/apps/absen||ops.py|update',
        ])

    def test_update_all_stops_after_failed_product(self):
        path = self.root / 'apps/order/infra/ops.py'
        path.write_text('import os\nassert os.environ["PRODUCT"] == "order"\nraise SystemExit(7)\n')
        self.git('add', 'apps/order/infra/ops.py')
        self.git('commit', '-qm', 'failed order fixture')
        self.git('push', '-q', 'origin', 'main')
        result = self.make('update', 'PRODUCT=all')
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('[order] Update', result.stdout)
        self.assertNotIn('[booking] Update', result.stdout)
        self.assertNotIn('[cash] Update', result.stdout)

    def test_update_all_stops_on_pull_failure(self):
        self.git('remote', 'set-url', 'origin', str(self.root / 'missing.git'))
        result = self.make('update', 'PRODUCT=all')
        self.assertNotEqual(result.returncode, 0)
        self.assertNotIn('[landing] Update', result.stdout)

    def test_update_stops_on_pull_failure(self):
        self.git('remote', 'set-url', 'origin', str(self.root / 'missing.git'))
        result = self.make('update', 'PRODUCT=cash')
        self.assertNotEqual(result.returncode, 0)
        self.assertNotIn('|ops.py|update', result.stdout)

    def test_update_rejects_non_main(self):
        self.git('checkout', '-qb', 'feature')
        result = self.make('update', 'PRODUCT=cash')
        self.assertNotEqual(result.returncode, 0)
        self.assertNotIn('|ops.py|update', result.stdout)

    def test_help_and_invalid_product(self):
        for args in ((), ('help',)):
            result = self.make(*args)
            self.assertEqual(result.returncode, 0)
            for action in ACTIONS:
                self.assertIn(action, result.stdout)
        for args in (('deploy', 'PRODUCT=unknown'),):
            self.assertNotEqual(self.make(*args).returncode, 0)

    def test_default_installation_dispatches_platform(self):
        for action in ("config", "deploy", "verify"):
            for selector in ((), ("PRODUCT=all",)):
                with self.subTest(action=action, selector=selector):
                    result = self.make(action, *selector)
                    self.assertEqual(result.returncode, 0, result.stderr)
                    self.assertEqual(result.stdout.strip(), "platform|" + action)

    def test_help_describes_all_operator_targets(self):
        result = self.make('help')
        self.assertEqual(result.returncode, 0, result.stderr)
        for target in ('help', *ACTIONS, 'admin', 'reset-password', 'logs', 'images'):
            self.assertRegex(result.stdout, rf'(?m)^  {target}\s+\S')
        for option in ('VERIFY_PUBLIC=1', 'ROLLBACK_IMAGE=', 'CASH_BUILD=0'):
            self.assertIn(option, result.stdout)

    def test_common_result_format_preserves_stdout(self):
        result = self.make("config", "PRODUCT=order")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("[order] config: berhasil.", result.stderr)
        self.assertTrue(result.stdout.strip().endswith("|ops.py|config"))

    def test_child_failure_propagates(self):
        (self.root / 'infra/deploy/landing.sh').write_text('exit 7\n')
        self.assertNotEqual(self.make('deploy', 'PRODUCT=landing').returncode, 0)

    def test_dirty_update_rejected(self):
        (self.root / 'apps/cash/infra/ops.py').write_text('raise SystemExit(0)\n')
        result = self.make('update', 'PRODUCT=cash')
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('bersih', result.stderr)


    def test_admin_prompt_rejects_short_without_echoing_password(self):
        result = subprocess.run(
            ['bash', '-c', 'source infra/deploy/admin.sh; read_admin_credentials 15 256'],
            cwd=self.root, env=self.env | {'ADMIN_EMAIL': 'fixture@example.test', 'ADMIN_PASSWORD': 'short-fixture'},
            text=True, capture_output=True, timeout=10)
        self.assertNotEqual(result.returncode, 0)
        self.assertNotIn('short-fixture', result.stdout + result.stderr)

    def test_admin_landing_rejected(self):
        result = self.make('admin', 'PRODUCT=landing')
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('tidak memiliki akun admin', result.stderr)

    def test_reset_password_dispatch(self):
        for product in ('cash', 'order', 'booking', 'kos', 'laundry', 'absen'):
            with self.subTest(product=product):
                result = self.make('reset-password', f'PRODUCT={product}')
                self.assertEqual(result.returncode, 0, result.stderr)
                script = 'ops.py'
                self.assertTrue(result.stdout.strip().endswith(f'|{script}|reset-password'))
        result = self.make('reset-password', 'PRODUCT=landing')
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('tidak memiliki akun admin', result.stderr)

    def test_cash_admin_dispatch(self):
        result = self.make('admin', 'PRODUCT=cash', ADMIN_EMAIL='fixture@example.test',
                           ADMIN_PASSWORD='synthetic-fixture-only')
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertTrue(result.stdout.strip().endswith('|ops.py|admin'))
        self.assertNotIn('synthetic-fixture-only', result.stdout + result.stderr)

    def test_logs_dispatch(self):
        for product in PRODUCTS:
            result = self.make('logs', f'PRODUCT={product}')
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertTrue(result.stdout.strip().endswith('|logs'))


if __name__ == '__main__':
    unittest.main()
