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
        jobs = re.findall(r"(?m)^  ([a-z0-9_]+):$", WORKFLOW.split("\njobs:\n", 1)[1])
        self.assertEqual(jobs, ["scope", "landing", "wedding", "cash", "order", "booking", "verification"])
        for name in GATES[:-1]:
            self.assertIn("needs: scope", job(name))
        self.assertIn("id: operations", job("scope"))
        self.assertNotIn("continue-on-error", job("scope"))
        self.assertIn('exit "$failed"', job("scope"))
        for name in GATES[:-1]:
            self.assertNotRegex(job(name), r"(?m)^    if:.*(?:always\(\)|failure\(\))")
        ordered(job("landing"), "01 · Preflight", "02 · Install", "04 · Unit", "05 · Production", "07 · Smoke", "08 · Source", "08 · Scan")
        ordered(job("wedding"), "01 · Check shell", "02 · Install locked service",
                "03 · Lint", "03 · Typecheck", "04 · Unit", "05 · Production",
                "05 · Build production containers", "06 · Service integration", "06 · Apply independent",
                "07 · Run browser", "08 · Scan", "08 · Source security")
        ordered(job("cash"), "01 · Preflight", "02 · Install", "03 · Static",
                "04 · Unit", "05 · Production", "06 · Prepare", "06 · Integration",
                "07 · E2E", "08 · Security")
        for name in ("order", "booking"):
            ordered(job(name), *(f"--ci-phase {phase}" for phase in
                ("preflight", "install", "lint", "typecheck", "unit", "build", "integration",
                 "e2e", "dependency", "source", "image", "cleanup")))

    def test_final_gate(self):
        gate = job("verification")
        program = textwrap.dedent(gate.split("python3 - <<'PY'\n", 1)[1].split("\n          PY", 1)[0])
        for product in (*GATES, "all"):
            selected = {p: str(product in (p, "all")).lower() for p in GATES}
            selected["operations_result"] = "success" if selected["operations"] == "true" else "skipped"
            required = {p: selected[p] == "true" for p in GATES[:-1]}
            results = {k: {"result": "success" if enabled else "skipped"} for k, enabled in required.items()}
            results["scope"] = {"result": "success", "outputs": selected}
            with tempfile.TemporaryDirectory() as directory:
                env = dict(os.environ, GITHUB_STEP_SUMMARY=str(Path(directory) / "summary"))
                def run(data):
                    return subprocess.run([sys.executable, "-c", program],
                        env=dict(env, JOB_RESULTS=json.dumps(data)), capture_output=True).returncode
                self.assertEqual(run(results), 0, product)
                self.assertNotEqual(run(dict(results, scope={"result": "failure", "outputs": selected})), 0)
                wrong = dict(selected, operations_result='failure')
                self.assertNotEqual(run(dict(results, scope={'result': 'success', 'outputs': wrong})), 0)
                for key, enabled in required.items():
                    if enabled:
                        for state in ("failure", "skipped", "cancelled"):
                            altered = dict(results, **{key: {"result": state}})
                            self.assertNotEqual(run(altered), 0, (product, key, state))


if __name__ == "__main__":
    unittest.main()
