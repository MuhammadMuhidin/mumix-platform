import argparse
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
TARGETS=["apps/landing/src/styles/brand.css","apps/cash/src/app/brand.css","apps/booking/src/app/brand.css","apps/order/src/app/brand.css","apps/wedding/services/web-frontend/src/app/brand.css"]
parser=argparse.ArgumentParser()
parser.add_argument("--check",action="store_true")
args=parser.parse_args()
source=(ROOT/"design-system/brand.css").read_bytes()
for target in TARGETS:
    path=ROOT/target
    if args.check:
        if path.read_bytes()!=source: raise SystemExit("Brand CSS drift: "+target)
    else: path.write_bytes(source)
print("MUMIX brand CSS: five product contexts")
