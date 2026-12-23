"""Common parallel product coordinator for Light and Full CI."""
from concurrent.futures import ThreadPoolExecutor
import os
from pathlib import Path
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[2]
PRODUCTS = ("landing", "order", "booking", "cash")


def stages(product, mode="light"):
    if mode == "full":
        return ("setup", "lint", "typecheck", "unit", "build", "integration", "e2e", "security")
    return ("setup", "lint", "typecheck", "unit",
            *(("integration",) if product != "landing" else ()), "security")


def run_product(product, execute, mode="light"):
    failed = []
    try:
        for stage in stages(product, mode):
            print(f"=== {product}: {stage} ===", flush=True)
            if execute(stage, product):
                failed.append(stage)
                # Cash scans available images even after a failed build/integration.
                if mode == "full" and product == "cash" and stage in ("build", "integration", "e2e"):
                    if execute("security", product):
                        failed.append("security")
                if mode == "full" and product == "landing":
                    execute("diagnostics", product)
                break
    finally:
        print(f"=== {product}: cleanup ===", flush=True)
        clean = execute("cleanup" if mode == "full" else "cleanup-all", product)
    if clean:
        failed.append("cleanup")
    return f"FAIL ({', '.join(failed)})" if failed else "PASS"


def run_all(execute, report, *, parallel=True, mode="light", selected=PRODUCTS):
    if not selected or any(p not in PRODUCTS for p in selected):
        raise ValueError("Invalid selection")
    results = {}
    with ThreadPoolExecutor(max_workers=len(selected) if parallel else 1) as pool:
        futures = {product: pool.submit(run_product, product, execute, mode) for product in selected}
        for product, future in futures.items():
            try:
                results[product] = future.result()
            except Exception as exc:
                print(f"::error::{product}: {exc}", flush=True)
                results[product] = "FAIL (worker)"
    report(results)
    return 0 if all(value == "PASS" for value in results.values()) else 1


def execute(stage, product, mode="light"):
    env = dict(os.environ, PRODUCT=product)
    if mode == "full":
        # Per-product state and caches; a single centrally owned scanner is shared.
        work = Path(env["RUNNER_TEMP"]) / ("mumix-v1-full-" + env["GITHUB_RUN_ID"] + "-" + env["GITHUB_RUN_ATTEMPT"]) / product
        work.mkdir(parents=True, exist_ok=True, mode=0o700)
        env.update(RUNNER_TEMP=str(work), npm_config_cache=str(work / "npm"),
                   TRIVY_CACHE_DIR=str(work / "trivy"),
                   XDG_CACHE_HOME=str(work / "xdg"),
                   PLAYWRIGHT_BROWSERS_PATH=str(work / "browsers"),
                   MUMIX_FULL_WORKER="1")
        command = ["bash", str(ROOT / "infra/runner/full" / (product + ".sh")), stage]
    else:
        command = ["bash", str(ROOT / "infra/runner/ci-light.sh"), stage, product]
    try:
        with subprocess.Popen(command, cwd=ROOT, env=env, stdout=subprocess.PIPE,
                              stderr=subprocess.STDOUT, text=True, errors="replace") as child:
            for line in child.stdout:
                if line.startswith("::add-mask::"):
                    print(line, end="", flush=True)
                else:
                    print(f"[{product}/{stage}] {line}", end="", flush=True)
            return child.wait()
    except OSError as exc:
        print(f"::error::{product}/{stage}: {exc}", flush=True)
        return 1


def report(results, mode="light"):
    lines = [f"### {mode.title()} CI: selected products", "", "| Product | Result |", "|---|---|"]
    lines += [f"| {product} | {status} |" for product, status in results.items()]
    if mode == "light":
        lines += ["", "Not a release attestation: no production build, full runtime integration, E2E or image scan."]
    output = "\n".join(lines) + "\n"
    print(output, flush=True)
    with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as summary:
        summary.write(output)


if __name__ == "__main__":
    mode = sys.argv[1] if len(sys.argv) == 2 else "light"
    product = os.environ.get("PRODUCT", "all")
    if mode not in ("light", "full") or product not in (*PRODUCTS, "all"):
        sys.exit("Invalid CI mode or product")
    parallel = os.environ.get("MUMIX_UBUNTU_CI") == "1"
    if mode == "full" and not parallel:
        sys.exit("Full coordinator requires guarded Ubuntu native")
    selected = PRODUCTS if product == "all" else (product,)
    raise SystemExit(run_all(lambda stage, p: execute(stage, p, mode),
                             lambda results: report(results, mode),
                             parallel=parallel, mode=mode, selected=selected))
