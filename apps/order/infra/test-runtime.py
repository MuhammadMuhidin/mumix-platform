"""Exercise production operator functions on the isolated, fresh order-dev stack.

Run only from the release verification integration phase after make start-dev.
The adapter never invokes main(), writes production release state, or uses .env.
"""
import os
import secrets
from pathlib import Path
from unittest.mock import patch
import ops


def main():
    revision = ops.current_revision()

    def dev_compose(rev, *args, capture=False, stdin=None):
        if rev != revision:
            raise RuntimeError("Unexpected fixture revision")
        return ops.run("bash", "infra/local.sh", *args, capture=capture, stdin=stdin)

    # Resolve only the explicitly scoped development containers. Fail before any
    # admin mutation if a container is missing or is not owned by order-dev.
    for service in ("postgres", "minio", "frontend"):
        cid = dev_compose(revision, "ps", "-q", service, capture=True)
        if not cid or "\n" in cid:
            raise RuntimeError("Expected one disposable " + service + " container")
        identity = ops.run("docker", "inspect", "--format",
                           '{{.Name}} {{index .Config.Labels "com.docker.compose.project"}} {{index .Config.Labels "com.docker.compose.service"}}',
                           cid, capture=True)
        if identity != f"/order-dev-{service} order-dev {service}":
            raise RuntimeError("Unexpected disposable container ownership")
    schema = ops.expected_schema()
    image = ops.image_id("local")
    record = {"revision": revision, "schema": schema, "image": image}
    username = "ci-admin-" + secrets.token_hex(6)
    password = secrets.token_hex(24)
    with patch.object(ops, "compose", side_effect=dev_compose), \
         patch.dict(os.environ, {"VERIFY_PUBLIC": "0", "ADMIN_USERNAME": username,
                                 "ADMIN_PASSWORD": password}):
        # Execute the actual production verification, including the exact
        # executable path, image identity and migration checksum checks.
        ops.verify(revision, record)
        count_sql = "SELECT count(*) FROM accounts WHERE role='ADMIN'"
        def admin_count():
            return dev_compose(revision, "exec", "-T", "postgres", "psql", "-XAt",
                               "-v", "ON_ERROR_STOP=1", "-U", "postgres", "-d", "order",
                               "-c", count_sql, capture=True)
        if admin_count() != "0":
            raise RuntimeError("Admin fixture requires a fresh database")
        ops.ensure_admin(revision)
        ops.ensure_admin(revision)
        if admin_count() != "1":
            raise RuntimeError("Admin bootstrap did not preserve exactly one admin")
        new_password = secrets.token_hex(24)
        with patch.object(ops.sys.stdin, "isatty", return_value=True), \
             patch.object(ops.sys.stderr, "isatty", return_value=True), \
             patch("builtins.input", return_value=username), \
             patch.object(ops.getpass, "getpass", return_value=new_password):
            ops.reset_admin_password(revision)
        ops.verify(revision, record)
    # Only the generated identity crosses phases. The browser fixture resets
    # its password through the operator without deleting the audited account.
    if "ORDER_TEST_ADMIN_FILE" in os.environ:
        with Path(os.environ["ORDER_TEST_ADMIN_FILE"]).open("x", encoding="ascii") as fixture:
            fixture.write(username + "\n")
    print("Order production operator bootstrap, reset and release verification passed.")


if __name__ == "__main__":
    main()
