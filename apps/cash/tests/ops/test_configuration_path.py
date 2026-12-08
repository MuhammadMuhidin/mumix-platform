"""Configuration path is identical for production and disposable operator fixtures."""
import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "infra"))
from state_paths import PRODUCT, configuration_path, state_directory


class ConfigurationPathTest(unittest.TestCase):
    def test_production_keeps_existing_dotenv(self):
        with patch.dict(os.environ, {}, clear=True):
            self.assertEqual(configuration_path("cash", PRODUCT / ".state/cash"), PRODUCT / ".env")
            self.assertEqual(configuration_path("cash-drill-test", PRODUCT / ".state/cash-drill-test"), PRODUCT / ".state/cash-drill-test/stack.env")

    def test_fixture_generator_never_writes_production_dotenv(self):
        with tempfile.TemporaryDirectory() as tmp, patch.dict(os.environ, {"CASH_STATE_ROOT": tmp}, clear=True):
            directory = state_directory("cash")
            self.assertEqual(configuration_path("cash", directory), directory / "stack.env")
