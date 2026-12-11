import importlib.util
from pathlib import Path
import unittest

spec=importlib.util.spec_from_file_location("audit",Path(__file__).with_name("database-security.py"))
audit=importlib.util.module_from_spec(spec)
spec.loader.exec_module(audit)


class SecurityTests(unittest.TestCase):
    def fixture(self):
        return {"roles":[{"name":role,"login":True,"unsafe":False,"schema_create":role=="cash_migrator",
                          "memberships":[]} for role in ("cash_migrator","cash_tenant","cash_public","cash_control")],
                "tables":[{"name":"members","owner":"cash_migrator","enabled":True,"forced":True,
                           "policies":2,"direct_grants":["cash_tenant","cash_migrator"]}]}

    def test_reference_contract(self):
        result=audit.evaluate("cash","single",self.fixture(),"cash_migrator",
                              ("cash_tenant","cash_control","cash_public"),["members"])
        self.assertEqual(result["status"],"PASS")

    def test_missing_force_and_public_grant_fail(self):
        fixture=self.fixture()
        fixture["tables"][0].update(forced=False,direct_grants=["cash_tenant","cash_public"])
        result=audit.evaluate("cash","single",fixture,"cash_migrator",
                              ("cash_tenant","cash_control","cash_public"),["members"])
        self.assertEqual(result["status"],"FAIL")
        self.assertEqual({x["check"] for x in result["checks"] if x["status"]=="FAIL"},
                         {"rls:members","control-public:members"})

    def test_wrong_container_identity(self):
        with self.assertRaises(ValueError):
            audit.container_id("cash",lambda args:"a"*64+" order postgres true")

    def test_incomplete_booking_never_passes(self):
        result=audit.evaluate("booking","single",{"roles":[],"tables":[]},"booking_migrator",
                              ("booking_runtime",),["bookings"])
        self.assertEqual(result["status"],"FAIL")
        self.assertTrue(any(x["check"]=="role-separation" and x["status"]=="FAIL" for x in result["checks"]))


if __name__=="__main__":
    unittest.main()
