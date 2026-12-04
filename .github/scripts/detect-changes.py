"""Select the product gates to run for one GitHub Actions event."""
import os
import re
import subprocess

GATES = frozenset({"landing", "wedding", "cash", "order", "booking", "identity", "operations"})
MANUAL = {
    "all": GATES,
    "landing": {"landing"},
    "wedding": {"wedding"},
    "cash": {"cash"},
    "order": {"order"},
    "booking": {"booking"},
    "identity": {"identity"},
    "operations": {"operations"},
}
WORKFLOWS = {
    ".github/workflows/landing-ci.yml": {"landing"},
    ".github/workflows/wedding-ci.yml": {"wedding"},
    ".github/workflows/wedding-security.yml": {"wedding"},
    ".github/workflows/wedding-docker-build-preflight.yml": {"wedding"},
    ".github/workflows/cash-verify.yml": {"cash"},
    ".github/workflows/operations.yml": {"operations"},
    ".github/workflows/ci.yml": GATES,
    ".github/workflows/security.yml": GATES,
    ".github/workflows/release.yml": GATES,
}


def git(*args):
    return subprocess.check_output(["git", *args], stderr=subprocess.DEVNULL)


def changed_paths(event, base, head):
    for revision in (base, head):
        if not re.fullmatch(r"[0-9a-f]{40}", revision) or revision == "0" * 40:
            raise ValueError("Difference requires two nonzero Git commit IDs")
        git("cat-file", "-e", f"{revision}^{{commit}}")
    if event == "pull_request":
        bases = git("merge-base", "--all", base, head).decode("ascii").splitlines()
        if len(bases) != 1:
            raise ValueError("Pull request has no unique merge base")
        base = bases[0]
    # Treat renames as a delete and an add so a cross-product move selects both.
    diff = git("diff", "--name-only", "--no-renames", "-z", base, head, "--")
    return [os.fsdecode(path) for path in diff.split(b"\0") if path]


def classify(paths):
    selected = set()
    for path in paths:
        if path in WORKFLOWS:
            selected.update(WORKFLOWS[path])
        elif path.startswith("docs/") or path in {"README.md", "AGENTS.md"}:
            continue
        elif path.startswith("infra/") and path.endswith(".md"):
            continue
        elif path.startswith("apps/identity/"):
            # Identity protocol/policy changes can affect every admin client.
            selected.update({"identity", "wedding", "cash", "order", "booking", "operations"})
        elif path.startswith("apps/landing/"):
            selected.add("landing")
            if path in {"apps/landing/Dockerfile", "apps/landing/docker-compose.yml"}:
                selected.add("operations")
        elif path.startswith("apps/order/"):
            selected.add("order")
            if path.startswith("apps/order/infra/") or path.startswith("apps/order/docker-compose") or path == "apps/order/Dockerfile":
                selected.add("operations")
        elif path.startswith("apps/booking/"):
            selected.add("booking")
            if (path.startswith(("apps/booking/infra/", "apps/booking/db/migrations/", "apps/booking/docker-compose"))
                    or path in {"apps/booking/Dockerfile", "apps/booking/.env.example"}):
                selected.add("operations")
        elif path.startswith("apps/cash/"):
            selected.add("cash")
            if path in {"apps/cash/Dockerfile", "apps/cash/infra/ops.py", "apps/cash/infra/configure.py"} or path.startswith("apps/cash/docker-compose"):
                selected.add("operations")
        elif path.startswith("apps/wedding/"):
            if path.startswith("apps/wedding/docs/") or path == "apps/wedding/AGENTS.md":
                continue
            selected.update({"wedding"})
            filename = path.rsplit("/", 1)[-1]
            if ((path.startswith("apps/wedding/services/") and filename.startswith("Dockerfile"))
                    or path == "apps/wedding/infra/deploy/migrate.Dockerfile"):
                if filename == "Dockerfile":
                    selected.add("operations")
            if (path.startswith("apps/wedding/infra/deploy/") or "/prisma/migrations/" in path
                    or path in {"apps/wedding/docker-compose.yml", "apps/wedding/.env.example"}):
                selected.add("operations")
        else:
            # Shared tooling and unclassified paths can affect every product.
            return set(GATES)
    return selected


def select(event, ref, base, head, product):
    if event == "workflow_dispatch":
        return MANUAL[product]
    if event not in {"pull_request", "push"}:
        raise ValueError("Unsupported CI event")
    try:
        paths = changed_paths(event, base, head)
    except (subprocess.CalledProcessError, ValueError):
        print("Git comparison unavailable. Running all verification gates.")
        return GATES
    return classify(paths)


def main():
    selected = select(os.environ["EVENT_NAME"], os.environ.get("EVENT_REF", ""),
                      os.environ.get("BASE_SHA", ""), os.environ.get("HEAD_SHA", ""),
                      os.environ.get("MANUAL_PRODUCT", ""))
    with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as output:
        for gate in sorted(GATES):
            print(f"{gate}={'true' if gate in selected else 'false'}", file=output)
    print("Verification gates: " + (", ".join(sorted(selected)) if selected else "none"))


if __name__ == "__main__":
    main()
