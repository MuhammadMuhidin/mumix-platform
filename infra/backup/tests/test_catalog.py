import datetime as dt
import hashlib
import json
import sys
import tempfile
import unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from archive import key_setup
from catalog import load,save,cleanup,select,record_restore

class CatalogTest(unittest.TestCase):
    def test_retention_authentication_and_quarantine(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp); key=root/"key"; key_setup(key)
            dest=root/"cash"; dest.mkdir(mode=0o700)
            now=dt.datetime.now(dt.timezone.utc)
            def entry(label,days,kind,restored=False,pinned=False):
                data=label.encode(); name=hashlib.sha256(data).hexdigest()+".gpg"
                path=dest/name; path.write_bytes(data); path.chmod(0o600)
                return {"archive":name,"created":(now-dt.timedelta(days=days)).isoformat(),
                        "kind":kind,"revision":"a"*40,"size":len(data),"verified":True,"pinned":pinned,
                        "restore":"ok" if restored else "none","restore_at":now.isoformat() if restored else None}
            old=entry("old",8,"daily"); tested=entry("tested",40,"daily",True)
            pre=entry("pre",29,"pre-migration"); manual=entry("manual",100,"manual")
            pinned=entry("pinned",40,"daily",pinned=True); fresh=entry("fresh",0,"daily")
            save("cash",key,dest,{"version":1,"product":"cash","entries":[old,tested,pre,manual,pinned,fresh]})
            record_restore("cash",key,dest,tested["archive"],"failed")
            self.assertEqual(cleanup("cash",key,dest,fresh["archive"],now),[old["archive"]])
            self.assertTrue((dest/tested["archive"]).exists())
            self.assertEqual(select("cash",key,dest).name,fresh["archive"])
            (dest/fresh["archive"]).write_bytes(b"corrupt")
            with self.assertRaises(ValueError):
                select("cash",key,dest)
            self.assertTrue((dest/"quarantine"/fresh["archive"]).exists())
            val=json.loads((dest/"catalog.json").read_text())
            val["body"]["entries"][0]["size"]+=1
            (dest/"catalog.json").write_text(json.dumps(val))
            with self.assertRaises(ValueError):
                load("cash",key,dest)
