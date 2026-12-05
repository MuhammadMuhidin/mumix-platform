"""Protect ordered CI phases and exercise the final fail-closed gate without Docker."""
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import textwrap
import unittest

ROOT = Path(__file__).resolve().parents[2]
WORKFLOW = (ROOT / ".github/workflows/ci.yml").read_text()
GATES = ("landing", "wedding", "cash", "order", "booking", "operations")


def job(name):
    match = re.search(rf"^  {name}:\n(.*?)(?=^  [a-z_]+:\n|\Z)", WORKFLOW, re.M | re.S)
    # Inputs also have two-space keys; CI job names are unique in this file.
    if not match:
        raise AssertionError(f"Missing job {name}")
    return match.group(1)


def ordered(source, *markers):
    position = 0
    for marker in markers:
        position = source.index(marker, position) + len(marker)


class FlowTests(unittest.TestCase):
    def test_workflow_manual_selection(self):
        for name in ("ci", "release"):
            source = (ROOT / f".github/workflows/{name}.yml").read_text()
            self.assertIn("options: [all, landing, wedding, cash, order, booking]", source)
            self.assertNotRegex(source, r"(?m)^  (push|pull_request|schedule):")

    def test_product_order(self):
        ordered(job("landing"), "01 · Preflight", "02 · Install", "04 · Unit",
                "05 · Production", "07 · Smoke", "08 · Scan")
        ordered(job("wedding_services"), "01 · Preflight", "02 · Install",
                "03 · Lint", "03 · Typecheck", "04 · Unit", "05 · Production",
                "06 · Service integration", "06 · Auth integration")
        self.assertIn("needs: [scope, wedding_infrastructure]", job("wedding_services"))
        ordered(job("wedding_e2e"), "Build production containers",
                "Apply independent PostgreSQL migrations", "07 · Run browser",
                "08 · Scan")
        ordered(job("cash"), "01 · Preflight", "02 · Install", "03 · Static",
                "04 · Unit", "05 · Production", "06 · Prepare", "06 · Integration",
                "07 · E2E", "08 · Security")
        for name in ("order", "booking"):
            source = (ROOT / f"apps/{name}/infra/verify-release.sh").read_text()
            ordered(source, *(f"{i:02d} ·" for i in range(1, 9)))
        self.assertIn("needs: [scope, landing]", job("landing_security"))
        self.assertIn("needs: [scope, wedding_e2e]", job("wedding_security"))

    def test_final_gate(self):
        gate = job("verification")
        program = textwrap.dedent(gate.split("python3 - <<'PY'\n", 1)[1].split("\n          PY", 1)[0])
        for product in (*GATES, "all"):
            selected = {p: str(product in (p, "all")).lower() for p in GATES}
            required = {p: selected[p] == "true" for p in GATES if p != "wedding"}
            for key in ("wedding_services", "wedding_infrastructure", "wedding_e2e", "wedding_security"):
                required[key] = selected["wedding"] == "true"
            required["landing_security"] = selected["landing"] == "true"
            results = {k: {"result": "success" if enabled else "skipped"} for k, enabled in required.items()}
            results["scope"] = {"result": "success", "outputs": selected}
            with tempfile.TemporaryDirectory() as directory:
                env = dict(os.environ, GITHUB_STEP_SUMMARY=str(Path(directory) / "summary"))
                def run(data):
                    return subprocess.run([sys.executable, "-c", program],
                        env=dict(env, JOB_RESULTS=json.dumps(data)), capture_output=True).returncode
                self.assertEqual(run(results), 0, product)
                for key, enabled in required.items():
                    if enabled:
                        for state in ("failure", "skipped", "cancelled"):
                            altered = dict(results, **{key: {"result": state}})
                            self.assertNotEqual(run(altered), 0, (product, key, state))


if __name__ == "__main__":
    unittest.main()
