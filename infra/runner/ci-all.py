"""Sequential all-product lightweight CI; reuse existing guarded stages."""
import os
from pathlib import Path
import subprocess

ROOT = Path(__file__).resolve().parents[2]
PRODUCTS = ("landing", "wedding", "order", "booking", "cash")
STAGE_NAMES = {
    "setup": "Setup", "lint": "Lint", "typecheck": "Typecheck",
    "unit": "Unit Test", "integration": "Integration Test",
    "security": "Security Audit", "wedding-all": "Wedding services (sequential)",
}


def stages(product):
    if product == "wedding":
        return ("wedding-all",)
    return ("setup", "lint", "typecheck", "unit",
            *(("integration",) if product != "landing" else ()), "security")


def run_all(execute, report):
    results = dict.fromkeys(PRODUCTS, "SKIPPED")
    for product in PRODUCTS:
        print(f"::group::{product.upper()} lightweight CI", flush=True)
        failed = None
        try:
            for stage in stages(product):
                print(f"=== {product}: {STAGE_NAMES[stage]} ===", flush=True)
                if execute(stage, product):
                    failed = stage
                    break
        finally:
            print(f"=== {product}: Cleanup ===", flush=True)
            clean = execute("cleanup-all", product)
            print("::endgroup::", flush=True)
        if clean:
            results[product] = "FAIL (cleanup)"
            print("::error::Cleanup failed; remaining products skipped.", flush=True)
            break
        results[product] = f"FAIL ({failed})" if failed else "PASS"
    report(results)
    return 0 if all(value == "PASS" for value in results.values()) else 1


def execute(stage, product):
    try:
        return subprocess.run(["bash", str(ROOT / "infra/runner/ci-light.sh"), stage, product],
                              cwd=ROOT, env=dict(os.environ, PRODUCT=product), check=False).returncode
    except OSError as exc:
        print(f"::error::{product}/{stage}: {exc}", flush=True)
        return 1


def report(results):
    lines = ["### Lightweight CI: all products", "", "| Product | Result |", "|---|---|"]
    lines += [f"| {product} | {status} |" for product, status in results.items()]
    lines += ["", "Not a release attestation: no production build, full runtime integration, E2E or image scan."]
    output = "\n".join(lines) + "\n"
    print(output, flush=True)
    with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as summary:
        summary.write(output)


if __name__ == "__main__":
    raise SystemExit(run_all(execute, report))
