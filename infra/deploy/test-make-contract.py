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
PRODUCTS = ('landing', 'wedding', 'cash', 'order', 'booking')
SMTP_PREFLIGHT = 'import sys\nassert sys.argv[1:] == ["validate"]\n'


class MakeContract(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.env = {'PATH': os.environ['PATH'], 'HOME': temp.name}
        for path in ('Makefile', 'infra/deploy/product.sh', 'infra/deploy/admin.sh'):
            dest = self.root / path
            dest.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(ROOT / path, dest)
        (self.root / 'infra/deploy/smtp-config.py').write_text(SMTP_PREFLIGHT)
        for path in ('infra/deploy/landing.sh', 'infra/deploy/wedding.sh',
                     'apps/wedding/infra/deploy/vps.sh', 'apps/cash/infra/build.sh'):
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

    def test_all_45_dispatch_paths(self):
        for product in PRODUCTS:
            for action in ACTIONS:
                with self.subTest(product=product, action=action):
                    script, forwarded, project = f'{product}.sh', action, product
                    if product == 'wedding' and action in ('config', 'deploy', 'update'):
                        script, forwarded = 'vps.sh', 'update-pinned' if action == 'update' else action
                    if product in ('order', 'booking'):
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
            f'{self.root}/apps/wedding|wedding|vps.sh|update-pinned',
            f'{self.root}/apps/order||ops.py|update',
            f'{self.root}/apps/booking||ops.py|update',
            f'{self.root}/apps/cash||ops.py|update',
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

    def test_backup_and_monitor_dispatch(self):
        for product in ("cash", "order", "booking"):
            result = self.make("backup", f"PRODUCT={product}")
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertTrue(result.stdout.strip().endswith("|ops.py|backup"))
        self.assertNotEqual(self.make("backup", "PRODUCT=all").returncode, 0)
        self.assertNotEqual(self.make("backup", "PRODUCT=cash", CASH_PROJECT="cash-restore-fixture").returncode, 0)
        (self.root / "infra/deploy/doctor.py").write_text(
            'import sys\nassert sys.argv[1:] == ["all", "--public", "--strict"]\n')
        result = self.make("monitor", "PRODUCT=all")
        self.assertEqual(result.returncode, 0, result.stderr)

    def test_help_and_invalid_product(self):
        for args in ((), ('help',)):
            result = self.make(*args)
            self.assertEqual(result.returncode, 0)
            for action in ACTIONS:
                self.assertIn(action, result.stdout)
        for args in (('deploy',), ('deploy', 'PRODUCT=unknown')):
            self.assertNotEqual(self.make(*args).returncode, 0)

    def test_help_describes_all_operator_targets(self):
        result = self.make('help')
        self.assertEqual(result.returncode, 0, result.stderr)
        for target in ('help', *ACTIONS, 'admin', 'reset-password', 'logs', 'images'):
            self.assertRegex(result.stdout, rf'(?m)^  {target}\s+\S')
        for option in ('VERIFY_PUBLIC=1', 'ROLLBACK_IMAGE=', 'ROLLBACK_REVISION=', 'CASH_BUILD=0'):
            self.assertIn(option, result.stdout)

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
        for product in ('wedding', 'cash', 'order', 'booking'):
            with self.subTest(product=product):
                result = self.make('reset-password', f'PRODUCT={product}')
                self.assertEqual(result.returncode, 0, result.stderr)
                script = 'wedding.sh' if product == 'wedding' else 'ops.py'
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


class WeddingSecrets(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.env = {'PATH': os.environ['PATH'], 'HOME': temp.name}
        for path in ('.env.example', 'infra/deploy/prepare-secrets.py'):
            dest = self.root / Path(path).name
            shutil.copyfile(ROOT / 'apps/wedding' / path, dest)
        self.path = self.root / '.env'
        self.path.write_bytes((self.root / '.env.example').read_bytes())

    def prepare(self, mode, **env):
        return subprocess.run(['python3', 'prepare-secrets.py', mode], cwd=self.root,
                              env=self.env | env, capture_output=True, text=True, timeout=15)

    def generate(self):
        result = self.prepare('--generate-missing')
        self.assertEqual(result.returncode, 0, result.stderr)
        return self.path.read_bytes()

    def test_fresh_all_secrets_unique_private_and_idempotent(self):
        before = self.generate()
        values = dict(re.findall(rb'^([A-Z_]+)=(.*)$', before, re.M))
        secret_values = [value for key, value in values.items() if key.endswith((b'_PASSWORD', b'_TOKEN'))]
        self.assertEqual(len(secret_values), 16)
        self.assertEqual(len(set(secret_values)), 16)
        self.assertTrue(all(re.fullmatch(rb'[a-f0-9]{64}', value) for value in secret_values))
        self.assertEqual(self.path.stat().st_mode & 0o777, 0o600)
        self.assertEqual(self.generate(), before)
        self.assertEqual(self.prepare('--validate-only').returncode, 0)
        self.assertEqual(self.path.read_bytes(), before)

    def test_existing_placeholders_fail_without_writes(self):
        before = self.path.read_bytes()
        self.assertNotEqual(self.prepare('--validate-only').returncode, 0)
        self.assertEqual(self.path.read_bytes(), before)

    def test_preserve_custom_secret_and_fill_missing(self):
        custom = b'a' * 64
        original = self.path.read_bytes()
        self.path.write_bytes(re.sub(rb'^AUTH_DB_PASSWORD=.*$', b'AUTH_DB_PASSWORD=' + custom, original, flags=re.M))
        self.assertIn(b'AUTH_DB_PASSWORD=' + custom, self.generate())

    def test_reject_invalid_custom_secret_without_writes(self):
        before = re.sub(rb'^AUTH_DB_PASSWORD=.*$', b'AUTH_DB_PASSWORD=weak', self.path.read_bytes(), flags=re.M)
        self.path.write_bytes(before)
        self.assertNotEqual(self.prepare('--generate-missing').returncode, 0)
        self.assertEqual(self.path.read_bytes(), before)

    def test_reject_shell_override_and_duplicate(self):
        before = self.generate()
        self.assertNotEqual(self.prepare('--validate-only', AUTH_DB_PASSWORD='override').returncode, 0)
        self.assertEqual(self.path.read_bytes(), before)
        duplicate = before + b'AUTH_DB_PASSWORD=duplicate\n'
        self.path.write_bytes(duplicate)
        self.assertNotEqual(self.prepare('--generate-missing').returncode, 0)
        self.assertEqual(self.path.read_bytes(), duplicate)


class WeddingDeployPreflight(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.wedding = self.root / 'apps/wedding'
        scripts = self.wedding / 'infra/deploy'
        scripts.mkdir(parents=True)
        for path in ('Makefile', 'infra/deploy/product.sh', 'infra/deploy/admin.sh'):
            dest = self.root / path
            dest.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(ROOT / path, dest)
        # This fixture exercises product secret/admin preflight after scanner and SMTP preflights.
        (self.root / 'infra/deploy/smtp-config.py').write_text(SMTP_PREFLIGHT)
        (self.root / 'infra/scanner').mkdir()
        (self.root / 'infra/scanner/manage.sh').write_text('test "$1" = verify\n')
        shutil.copyfile(ROOT / 'apps/wedding/.env.example', self.wedding / '.env.example')
        shutil.copyfile(ROOT / 'apps/wedding/infra/deploy/prepare-secrets.py', scripts / 'prepare-secrets.py')
        # Use a disposable host lock instead of competing with a real operator.
        script = (ROOT / 'apps/wedding/infra/deploy/vps.sh').read_text()
        (scripts / 'vps.sh').write_text(script.replace('/run/lock/wedding-deploy.lock', str(self.root / 'wedding.lock')))
        docker = self.root / 'docker'
        docker.write_text('#!/bin/sh\n'
                          'case "$1 $2" in\n'
                          '  "volume ls") [ "$FIXTURE_STATE" != down ] || exit 1; [ "$FIXTURE_STATE" != volume ] || echo wedding_postgres_data;;\n'
                          '  "ps -aq") [ "$FIXTURE_STATE" != container ] || echo fixture-container;;\n'
                          '  *) echo "Unexpected Docker command" >&2; exit 99;;\n'
                          'esac\n')
        docker.chmod(0o700)
        self.env = {'PATH': str(self.root) + ':' + os.environ['PATH'], 'HOME': temp.name,
                    'ADMIN_EMAIL': 'fixture@example.test', 'ADMIN_PASSWORD': 'short'}
        self.path = self.wedding / '.env'

    def deploy(self, state):
        return subprocess.run(['make', 'deploy', 'PRODUCT=wedding'], cwd=self.root,
                              env=self.env | {'FIXTURE_STATE': state}, capture_output=True, text=True, timeout=15)

    def test_fresh_initializes_env_before_admin_validation(self):
        result = self.deploy('fresh')
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('12', result.stderr)
        before = self.path.read_bytes()
        self.assertRegex(before, rb'AUTH_DB_PASSWORD=[a-f0-9]{64}\n')
        self.assertEqual(self.path.stat().st_mode & 0o777, 0o600)
        self.assertNotEqual(self.deploy('fresh').returncode, 0)
        self.assertEqual(self.path.read_bytes(), before)

    def test_existing_state_or_daemon_failure_never_creates_env(self):
        for state in ('volume', 'container', 'down'):
            with self.subTest(state=state):
                self.assertNotEqual(self.deploy(state).returncode, 0)
                self.assertFalse(self.path.exists())

    def test_existing_state_rejects_template_without_rewriting(self):
        before = (self.wedding / '.env.example').read_bytes()
        self.path.write_bytes(before)
        result = self.deploy('volume')
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('Production configuration requires', result.stderr)
        self.assertEqual(self.path.read_bytes(), before)


if __name__ == '__main__':
    unittest.main()
