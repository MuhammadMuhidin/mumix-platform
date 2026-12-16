"""Require every selected product and the common gate; no skipped success."""
import json
import os
import sys

PRODUCTS = ("landing", "order", "booking", "cash")


def verify(product, results):
    if product not in (*PRODUCTS, "all") or set(results) != {"shared", *PRODUCTS}:
        raise ValueError("Incomplete or invalid gate selection/results")
    expected = {"shared": "success", **{
        name: "success" if product in (name, "all") else "skipped" for name in PRODUCTS
    }}
    rows = [(name, status, results[name].get("result")) for name, status in expected.items()]
    return rows, all(expected_status == actual for _, expected_status, actual in rows)


def main():
    rows, passed = verify(os.environ["PRODUCT"], json.loads(os.environ["JOB_RESULTS"]))
    lines = ["## Platform CI", "", "| Job | Expected | Actual |", "|---|---|---|"]
    lines.extend(f"| {name} | {expected} | {actual} |" for name, expected, actual in rows)
    output = "\n".join(lines) + "\n"
    print(output)
    with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as summary:
        summary.write(output)
    return 0 if passed else 1


if __name__ == "__main__":
    sys.exit(main())
