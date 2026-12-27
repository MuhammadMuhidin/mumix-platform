import subprocess
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]
PRODUCTS = ("landing", "cash", "order", "booking", "kos", "laundry", "absen")


def scope(product):
    return subprocess.run(
        [
            "bash",
            "-c",
            'source infra/verify/ci-scope.sh; configure_ci_scope "$1" || exit $?; '
            'printf "%s\\n" "${products[*]}" "${stages[*]}"; '
            'for p in landing cash order booking kos laundry absen; do '
            'if ci_includes_product "$p"; then printf "%s " "$p"; fi; done',
            "scope-test",
            product,
        ],
        cwd=ROOT,
        text=True,
        capture_output=True,
        check=False,
    )


class LocalCiScopeTest(unittest.TestCase):
    def test_full_scope_preserves_all_stages(self):
        result = scope("")
        self.assertEqual(result.returncode, 0, result.stderr)
        products, stages, included = result.stdout.splitlines()
        self.assertEqual(products.split(), list(PRODUCTS))
        self.assertEqual(
            stages.split(),
            ["preflight", "install", "static", "unit", *PRODUCTS, "shared-security"],
        )
        self.assertEqual(included.split(), list(PRODUCTS))

    def test_product_scopes_keep_shared_gates_and_only_selected_product(self):
        for product in PRODUCTS:
            with self.subTest(product=product):
                result = scope(product)
                self.assertEqual(result.returncode, 0, result.stderr)
                products, stages, included = result.stdout.splitlines()
                self.assertEqual(products.split(), [product])
                self.assertEqual(
                    stages.split(),
                    ["preflight", "install", "static", "unit", product, "shared-security"],
                )
                self.assertEqual(included.split(), [product])
                command = subprocess.run(
                    ["make", "-n", f"ci-{product}-local"],
                    cwd=ROOT,
                    text=True,
                    capture_output=True,
                    check=True,
                )
                self.assertEqual(
                    command.stdout.strip(),
                    f"bash infra/verify/ci-full-local.sh --product {product}",
                )

    def test_unknown_product_is_rejected(self):
        result = scope("unknown")
        self.assertEqual(result.returncode, 2, result.stderr)
        self.assertIn("Unknown CI product: unknown", result.stderr)
        result = subprocess.run(
            ["bash", "infra/verify/ci-full-local.sh", "--product", "unknown"],
            cwd=ROOT,
            text=True,
            capture_output=True,
            check=False,
        )
        self.assertEqual(result.returncode, 2, result.stderr)
        self.assertIn("Unknown CI product: unknown", result.stderr)


if __name__ == "__main__":
    unittest.main()
