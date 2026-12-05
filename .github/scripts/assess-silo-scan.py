#!/usr/bin/env python3
"""Assess the unmodified Trivy JSON for one pinned SILO image.

This is a narrow fixed-CVE disposition, not a global ignore list.
All other HIGH/CRITICAL findings and malformed/incomplete reports fail closed.
"""
import json
import sys

IMAGE = "docker.io/pgsty/silo:RELEASE.2026-11-12T00-00-00Z@sha256:c20d112390b9a9ce8c11b8af95ad35bcaa62f4759663c09c936cd8d2b511f329"
DIGEST = IMAGE.split("@")[1]
VERSION = "v0.0.0-20261112032852-44e848fedf8c"
CVE = "CVE-2026-39414"
FIX = {
    "status": "fixed",
    "source_commit": "44e848fedf8cec3d8c0da4b1aa8422390a2b7a8b",
    "fix_commits": ["3252d5b7f349e0ea41987761e4487972ea977e15", "fd69c89d05d3205fb237c9603c638668f83c857a"],
    "advisory": "https://silo.pigsty.io/blog/security/cve-2026-39414/",
    "complete_fix_release": "RELEASE.2026-06-18T00-00-00Z",
}


def assess(report, image_id):
    if report.get("ArtifactName") != IMAGE or report.get("ArtifactType") != "container_image":
        raise ValueError("Unexpected scan artifact")
    metadata = report.get("Metadata") or {}
    if metadata.get("ImageID") != image_id or not any(
        isinstance(x, str) and x.rsplit("@", 1)[-1] == DIGEST
        for x in metadata.get("RepoDigests", [])
    ):
        raise ValueError("Report not bound to the expected local image and registry digest")
    results = report.get("Results")
    if not isinstance(results, list):
        raise ValueError("Missing scan results")
    required = {"usr/bin/silo", "usr/bin/mcli"}
    binary_targets = {r.get("Target") for r in results if r.get("Type") == "gobinary"}
    if not required.issubset(binary_targets) or not any(r.get("Class") == "os-pkgs" for r in results):
        raise ValueError("Missing expected OS or Go binary scan targets")
    fixed = []
    blocking = []
    for result in results:
        for vuln in result.get("Vulnerabilities") or []:
            item = {"target": result.get("Target"), "package": vuln.get("PkgName"),
                    "version": vuln.get("InstalledVersion"), "id": vuln.get("VulnerabilityID"),
                    "severity": vuln.get("Severity")}
            if (result.get("Target") == "usr/bin/silo" and result.get("Type") == "gobinary"
                    and item == {"target": "usr/bin/silo", "package": "github.com/minio/minio",
                                 "version": VERSION, "id": CVE, "severity": "HIGH"}):
                fixed.append(item | FIX)
            else:
                blocking.append(item)
    if len(fixed) > 1:
        raise ValueError("Unexpected duplicate fixed finding")
    return {"raw_high_critical": len(fixed) + len(blocking), "verified_fixed": fixed,
            "unresolved_high_critical": blocking}


def main():
    report_path, image_id, output_path = sys.argv[1:]
    with open(report_path) as stream:
        result = assess(json.load(stream), image_id)
    with open(output_path, "w") as stream:
        json.dump(result, stream, indent=2)
        stream.write("\n")
    print(json.dumps(result, indent=2))
    return 1 if result["unresolved_high_critical"] else 0


if __name__ == "__main__":
    sys.exit(main())
