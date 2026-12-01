import os
import sys
from operation import restore_test

if __name__ == "__main__":
    try:
        if sys.argv[1:] != ["restore-test"]:
            raise ValueError("Unknown backup action")
        product = os.environ.get("PRODUCT", "")
        if product not in {"cash", "order", "booking", "wedding"}:
            raise ValueError("Select supported product")
        restore_test(product, os.environ.get("ARCHIVE", ""))
    except (Exception, SystemExit):
        print("Restore-test failed; see private operator status. Production was not restored.", file=sys.stderr)
        sys.exit(1)
