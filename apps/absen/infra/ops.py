import runpy
import sys
from pathlib import Path
sys.argv.insert(1, "absen")
runpy.run_path(str(Path(__file__).resolve().parents[3] / "infra/deploy/operational_product.py"), run_name="__main__")
