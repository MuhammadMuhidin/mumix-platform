"""Fail closed unless preparation, shared and every selected product passed."""
import json
import os
import sys

PRODUCTS = ("landing", "order", "booking", "cash", "kos", "laundry", "absen")


def verify(selection, results):
    if selection not in (*PRODUCTS, "all", "shared") or set(results) != {"preparation", "shared", *PRODUCTS}:
        raise ValueError("Invalid or incomplete CI result set")
    expected = {"preparation": "success", "shared": "success", **{
        p: "success" if selection in ("all", p) else "skipped" for p in PRODUCTS
    }}
    rows = [(name, state, results[name].get("result")) for name, state in expected.items()]
    return rows, all(want == actual for _, want, actual in rows)


if __name__ == "__main__":
    rows, passed = verify(os.environ["PRODUCT"], json.loads(os.environ["JOB_RESULTS"]))
    lines = ["## Full CI", "", "| Gate | Expected | Actual |", "|---|---|---|"]
    lines += [f"| {name} | {want} | {actual} |" for name, want, actual in rows]
    summary = "\n".join(lines) + "\n"
    print(summary)
    with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as stream:
        stream.write(summary)
    sys.exit(0 if passed else 1)
