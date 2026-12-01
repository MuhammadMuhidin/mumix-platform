"""Local non-production validation. No Docker, network, timers or real backups."""
import ast
import subprocess
import sys
from pathlib import Path

ROOT=Path(__file__).resolve().parents[2]
BACKUP=ROOT/"infra/backup"
def main():
    for path in sorted(BACKUP.rglob("*.py")):
        ast.parse(path.read_text(),filename=str(path))
    for product in ("cash","order","booking"):
        path=ROOT/"apps"/product/"infra/ops.py"
        ast.parse(path.read_text(),filename=str(path))
    for name in ("infra/deploy/product.sh","infra/deploy/wedding.sh","apps/wedding/infra/deploy/vps.sh"):
        subprocess.run(["bash","-n",str(ROOT/name)],check=True)
    subprocess.run([sys.executable,"-B","-m","unittest","discover","-s",str(BACKUP/"tests"),"-v"],
                   cwd=ROOT,check=True)
    print("Source syntax and local unit tests completed. This does not certify Docker or production activation.")
if __name__=="__main__":
    main()
