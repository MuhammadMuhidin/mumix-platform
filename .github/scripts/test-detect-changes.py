"""Regression fixtures for the shared CI change selector."""
import importlib.util
import os
from pathlib import Path
import subprocess
import tempfile
import unittest

SCRIPT = Path(__file__).with_name("detect-changes.py").resolve()
spec = importlib.util.spec_from_file_location("detect_changes", SCRIPT)
ci = importlib.util.module_from_spec(spec)
spec.loader.exec_module(ci)
MAIN = "refs/heads/main"


class ClassifyTests(unittest.TestCase):
    def test_order_operations_select_shared_gate(self):
        self.assertEqual(ci.classify(["apps/order/infra/ops.py"]), {"order", "operations"})

    def test_prisma_product_migrations_select_shared_gate(self):
        for product in ("cash", "order"):
            with self.subTest(product=product):
                path = f"apps/{product}/prisma/migrations/123_change/migration.sql"
                self.assertEqual(ci.classify([path]), {product, "operations"})

    def test_order_only_excludes_existing_products(self):
        self.assertEqual(ci.classify(["apps/order/src/modules/order/pricing.ts"]), {"order"})
        self.assertEqual(ci.select("workflow_dispatch", MAIN, "", "", "order"), {"order"})

    def test_booking_only_excludes_existing_products(self):
        self.assertEqual(ci.classify(["apps/booking/src/app/page.jsx"]), {"booking"})
        self.assertEqual(ci.select("workflow_dispatch", MAIN, "", "", "booking"), {"booking"})
        self.assertIn("booking", ci.select("workflow_dispatch", MAIN, "", "", "all"))

    def test_booking_deployment_changes_select_shared_gate(self):
        for path in ("infra/ops.py", "db/migrations/001.sql", "docker-compose.yml",
                     "Dockerfile", ".env.example"):
            with self.subTest(path=path):
                self.assertEqual(ci.classify(["apps/booking/" + path]), {"booking", "operations"})

    def test_new_product_classification(self):
        for p in ("kos", "laundry", "absen"):
            self.assertEqual(ci.classify([f"apps/{p}/src/app/page.jsx"]), {p})
            self.assertEqual(ci.classify([f"apps/{p}/db/migrations/0001_initial.sql"]), {p, "operations"})
            self.assertEqual(ci.select("workflow_dispatch", MAIN, "", "", p), {p})

    def test_cash_only_excludes_other_products(self):
        self.assertEqual(ci.classify(["apps/cash/src/cash.ts"]), {"cash"})
        self.assertEqual(ci.classify(["apps/cash/infra/ops.py"]), {"cash", "operations"})
        self.assertEqual(ci.classify([".github/workflows/cash-verify.yml"]), ci.GATES)

    def test_docker_context_and_migration_paths_preserve_specific_gates(self):
        self.assertEqual(ci.classify(["apps/landing/docker-compose.yml"]), {"landing", "operations"})
        self.assertEqual(ci.classify(["apps/landing/Dockerfile"]), {"landing", "operations"})
        self.assertEqual(ci.classify(["apps/cash/Dockerfile"]), {"cash", "operations"})

    def test_shared_code_and_docs(self):
        self.assertEqual(ci.classify(["Makefile"]), ci.GATES)
        self.assertEqual(ci.classify([".github/workflows/platform-ci.yml"]), ci.GATES)
        self.assertEqual(ci.classify(["infra/docker/image-policy.conf"]), ci.GATES)
        self.assertEqual(ci.classify(["docs/migration/new.md", "README.md", "infra/deploy/README.md"]), set())

    def test_manual_selection(self):
        self.assertEqual(ci.select("workflow_dispatch", MAIN, "", "", "cash"), {"cash"})
        self.assertEqual(ci.select("workflow_dispatch", MAIN, "", "", "operations"), {"operations"})
        self.assertEqual(ci.select("workflow_dispatch", MAIN, "", "", "all"), ci.GATES)
        with self.assertRaises(KeyError):
            ci.select("workflow_dispatch", MAIN, "", "", "unknown")


class ActiveProductInventoryTests(unittest.TestCase):
    def test_active_products_and_retired_source_references(self):
        root = SCRIPT.parents[2]
        tracked = subprocess.check_output(
            ["git", "-C", str(root), "ls-files", "-z"], text=True
        ).split("\0")
        products = {p.split("/")[1] for p in tracked if p.startswith("apps/")}
        self.assertEqual(products, {"landing", "cash", "order", "booking", "kos", "laundry", "absen"})
        retired = "wed" + "ding"
        self.assertFalse([p for p in tracked if retired in p.lower()])
        result = subprocess.run(
            ["git", "-C", str(root), "grep", "-I", "-i", "-n", "-e", retired, "--"],
            text=True, capture_output=True
        )
        self.assertIn(result.returncode, (0, 1), result.stderr)
        # The portal's negative regression assertion is the only permitted mention.
        allowed = "  assert.doesNotMatch(html, /" + retired + "|undangan pernikahan|blossom\\.svg/i);"
        remaining = []
        for line in result.stdout.splitlines():
            path, _, content = line.split(":", 2)
            if path != "apps/landing/tests/portal.test.mjs" or content != allowed:
                remaining.append(line)
        self.assertFalse(remaining, "\n".join(remaining))


class GitTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.addCleanup(os.chdir, os.getcwd())
        os.chdir(directory.name)
        self.git("init", "-q", "-b", "main")
        self.write("apps/cash/keep.txt")
        self.write("apps/order/keep.txt")
        self.baseline = self.commit()

    def git(self, *args):
        return subprocess.check_output(["git", "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid",
                                        *args], stderr=subprocess.DEVNULL, text=True).strip()

    def write(self, filename, content="fixture\n"):
        file = Path(filename)
        file.parent.mkdir(parents=True, exist_ok=True)
        file.write_text(content)

    def commit(self):
        self.git("add", "-A")
        self.git("commit", "-qm", "Synthetic comparison")
        return self.git("rev-parse", "HEAD")

    def test_rename_across_products_includes_old_and_new_paths(self):
        filename = "apps/cash/renamed\nfile.txt"
        self.git("mv", "apps/order/keep.txt", filename)
        head = self.commit()
        paths = ci.changed_paths("push", self.baseline, head)
        self.assertEqual(set(paths), {"apps/order/keep.txt", filename})
        self.assertEqual(ci.classify(paths), {"order", "cash"})

    def test_deletion_selects_the_old_product(self):
        Path("apps/cash/keep.txt").unlink()
        head = self.commit()
        self.assertEqual(ci.select("push", MAIN, self.baseline, head, ""), {"cash"})

    def test_pr_merge_base_excludes_unrelated_target_branch_commits(self):
        self.git("switch", "-qc", "feature")
        self.write("apps/cash/keep.txt", "changed\n")
        head = self.commit()
        self.git("switch", "-q", "main")
        self.write("apps/order/keep.txt", "main changed\n")
        base = self.commit()
        self.assertEqual(ci.select("pull_request", MAIN, base, head, ""), {"cash"})
        # Snapshot diff keeps both sides for a push that rewrites history.
        self.assertEqual(ci.select("push", MAIN, base, head, ""), {"cash", "order"})

    def test_more_than_three_hundred_changes_do_not_truncate_dispatch(self):
        for index in range(320):
            self.write(f"docs/fixture/{index}.md")
        self.write("infra/docker/shared-policy.conf")
        head = self.commit()
        paths = ci.changed_paths("push", self.baseline, head)
        self.assertEqual(len(paths), 321)
        self.assertIn("infra/docker/shared-policy.conf", paths)
        self.assertEqual(ci.classify(paths), ci.GATES)

    def test_missing_or_zero_reference_runs_all_gates(self):
        for event, base in (("push", "0" * 40), ("pull_request", "a" * 40)):
            with self.subTest(event=event, base=base):
                self.assertEqual(ci.select(event, MAIN, base, self.baseline, ""), ci.GATES)

    def test_output_contains_only_the_fixed_job_flags(self):
        self.write("apps/cash/src/local.ts")
        head = self.commit()
        output = Path("outputs.txt")
        env = dict(os.environ, EVENT_NAME="push", EVENT_REF=MAIN, BASE_SHA=self.baseline,
                   HEAD_SHA=head, GITHUB_OUTPUT=str(output))
        subprocess.run(["python3", str(SCRIPT)], env=env, check=True, capture_output=True, text=True)
        self.assertEqual(dict(line.split("=", 1) for line in output.read_text().splitlines()),
                         {name: "true" if name == "cash" else "false" for name in ci.GATES})


if __name__ == "__main__":
    unittest.main()
