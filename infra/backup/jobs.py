"""Serial job runner with explicit retryable failure and aggregate result."""
import contextlib
import fcntl
import os
import time
from pathlib import Path

from archive import private_dir, private_file

PRODUCTS = ("wedding", "cash", "order", "booking")


class Retryable(RuntimeError):
    pass


class Overloaded(Retryable):
    pass


@contextlib.contextmanager
def serial_lock(path: Path):
    private_dir(path.parent)
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_NOFOLLOW, 0o600)
    with os.fdopen(fd, "w") as stream:
        private_file(path)
        try:
            fcntl.flock(stream, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            raise Retryable("Another platform backup job is running") from None
        yield


def run_serial(products, job, pause=time.sleep):
    if len(set(products)) != len(products) or any(p not in PRODUCTS for p in products):
        raise ValueError("Invalid scheduled product list")
    results = {}
    for product in products:
        for attempt in range(1, 4):
            try:
                job(product)
            except Overloaded:
                results[product] = {"state": "deferred", "attempts": attempt}
                break
            except Retryable:
                if attempt < 3:
                    pause(30 * 2 ** (attempt - 1))
                    continue
                results[product] = {"state": "failed", "attempts": attempt}
            except (Exception, SystemExit):
                # Deliberately do not serialize exception messages containing secrets.
                results[product] = {"state": "failed", "attempts": attempt}
            else:
                results[product] = {"state": "ok", "attempts": attempt}
            break
    return results
