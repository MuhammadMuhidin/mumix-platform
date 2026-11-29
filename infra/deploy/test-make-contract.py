"""Exercise every public Make target with isolated dispatch and secret fixtures."""
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[2]
ACTIONS = ('config', 'status', 'verify', 'build', 'deploy', 'update', 'restart', 'rollback')
PRODUCTS = ('landing', 'wedding', 'cash')


class MakeContract(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.env = {'PATH': os.environ['PATH'], 'HOME': temp.name}
        for path in ('Makefile', 'infra/deploy/product.sh'):
            dest = self.root / path
            dest.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(ROOT / path, dest)
        for path in ('infra/deploy/landing.sh', 'infra/deploy/wedding.sh',
                     'apps/wedding/infra/deploy/vps.sh', 'apps/cash/infra/build.sh'):
            dest = self.root / path
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_text('printf "%s|%s|%s|%s\\n" "$PWD" "${COMPOSE_PROJECT_NAME:-}" "${BASH_SOURCE[0]##*/}" "$*"\n')
        (self.root / 'apps/landing').mkdir()
        (self.root / 'apps/cash/infra/ops.py').write_text(
            'import os, sys\nprint("|".join((os.getcwd(), os.getenv("COMPOSE_PROJECT_NAME", ""), "ops.py", sys.argv[1])))\n')
        self.git('init', '-q')
        self.git('add', '.')
        self.git('commit', '-qm', 'fixture')

    def git(self, *args):
        return subprocess.check_output(['git', '-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.test', *args], cwd=self.root, env=self.env, text=True).strip()

    def make(self, *args, **env):
        return subprocess.run(['make', '--no-print-directory', *args], cwd=self.root,
                              env=self.env | env, text=True, capture_output=True, timeout=15)

    def test_all_24_dispatch_paths(self):
        for product in PRODUCTS:
            for action in ACTIONS:
                with self.subTest(product=product, action=action):
                    script, forwarded, project = f'{product}.sh', action, 'mumix' if product == 'landing' else product
                    if product == 'wedding' and action in ('deploy', 'update'):
                        script, forwarded = 'vps.sh', 'update-pinned' if action == 'update' else action
                    if product == 'cash':
                        project, script = '', 'ops.py'
                        if action == 'build':
                            script, forwarded = 'build.sh', ''
                    result = self.make(action, f'PRODUCT={product}')
                    self.assertEqual(result.returncode, 0, result.stderr)
                    self.assertEqual(result.stdout.strip(), '|'.join((str(self.root / 'apps' / product), project, script, forwarded)))

    def test_help_and_invalid_product(self):
        for args in ((), ('help',)):
            result = self.make(*args)
            self.assertEqual(result.returncode, 0)
            for action in ACTIONS:
                self.assertIn(action, result.stdout)
        for args in (('deploy',), ('deploy', 'PRODUCT=unknown')):
            self.assertNotEqual(self.make(*args).returncode, 0)

    def test_child_failure_propagates(self):
        (self.root / 'infra/deploy/landing.sh').write_text('exit 7\n')
        self.assertNotEqual(self.make('deploy', 'PRODUCT=landing').returncode, 0)

    def test_dirty_update_rejected(self):
        (self.root / 'apps/cash/infra/ops.py').write_text('raise SystemExit(0)\n')
        result = self.make('update', 'PRODUCT=cash')
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('bersih', result.stderr)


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


if __name__ == '__main__':
    unittest.main()
