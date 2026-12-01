import hashlib
import sys
import unittest
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from wedding_revision import image_tags,find_source

class WeddingRevisionTest(unittest.TestCase):
    def test_tag_mapping(self):
        values=[format(i,"040x") for i in range(10)]
        with patch("wedding_revision.git",return_value="\n".join(values)):
            tags=image_tags("a"*40)
        self.assertEqual(tags["frontend"],"wedding-frontend:"+values[0])
        self.assertEqual(tags["worker"],tags["backend"])
        self.assertEqual(tags["minio"],"wedding-minio:"+values[6])
        raw=("".join(x+"\n" for x in values[2:6])).encode()
        self.assertEqual(tags["backend"],"wedding-backend:"+hashlib.sha1(b"blob "+str(len(raw)).encode()+b"\0"+raw).hexdigest())
    def test_no_guess(self):
        with patch("wedding_revision.git",return_value=""),patch("wedding_revision.image_tags",return_value={"frontend":"other"}):
            with self.assertRaises(ValueError):
                find_source("a"*40,{"frontend":"active"},{})
