import sys
import unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from staging import encrypted_ancestry

class StagingTest(unittest.TestCase):
    def test_crypt_ancestry(self):
        disk={"type":"disk"}
        crypt={"type":"crypt","children":[disk]}
        self.assertTrue(encrypted_ancestry([{"type":"lvm","children":[crypt]}]))
        self.assertFalse(encrypted_ancestry([{"type":"part","children":[disk]}]))
        self.assertFalse(encrypted_ancestry([{"type":"lvm","children":[crypt,disk]}]))
        self.assertFalse(encrypted_ancestry([]))
