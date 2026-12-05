#!/usr/bin/env python3
import copy
import importlib.util
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location("policy", Path(__file__).with_name("assess-silo-scan.py"))
policy = importlib.util.module_from_spec(spec)
spec.loader.exec_module(policy)
ID = "sha256:" + "a"*64


class TestPolicy(unittest.TestCase):
    def report(self):
        return {"ArtifactName": policy.IMAGE, "ArtifactType": "container_image",
                "Metadata": {"ImageID": ID, "RepoDigests": ["pgsty/silo@" + policy.DIGEST]},
                "Results": [{"Target": "silo (redhat 9.9)", "Class": "os-pkgs"},
                            {"Target": "usr/bin/mcli", "Type": "gobinary"},
                            {"Target": "usr/bin/silo", "Type": "gobinary",
                             "Vulnerabilities": [{"PkgName": "github.com/minio/minio",
                                 "InstalledVersion": policy.VERSION, "VulnerabilityID": policy.CVE,
                                 "Severity": "HIGH"}]}]}

    def test_exact_fixed(self):
        result = policy.assess(self.report(), ID)
        self.assertEqual(result["raw_high_critical"], 1)
        self.assertEqual(len(result["verified_fixed"]), 1)
        self.assertFalse(result["unresolved_high_critical"])

    def test_other_findings_block(self):
        for field, value in (("PkgName", "other"), ("InstalledVersion", "other"),
                             ("VulnerabilityID", "CVE-OTHER"), ("Severity", "CRITICAL")):
            report = self.report()
            report["Results"][2]["Vulnerabilities"][0][field] = value
            self.assertEqual(len(policy.assess(report, ID)["unresolved_high_critical"]), 1)

    def test_other_binary_blocks(self):
        report = self.report()
        report["Results"][1]["Vulnerabilities"] = report["Results"][2].pop("Vulnerabilities")
        self.assertEqual(len(policy.assess(report, ID)["unresolved_high_critical"]), 1)

    def test_digest_mismatch(self):
        report = self.report()
        report["Metadata"]["RepoDigests"] = []
        with self.assertRaises(ValueError):
            policy.assess(report, ID)

    def test_missing_binary(self):
        report = self.report()
        report["Results"].pop()
        with self.assertRaises(ValueError):
            policy.assess(report, ID)

    def test_id_mismatch(self):
        with self.assertRaises(ValueError):
            policy.assess(self.report(), "sha256:" + "b"*64)


if __name__ == "__main__":
    unittest.main()
