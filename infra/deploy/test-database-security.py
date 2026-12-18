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

    def test_new_product_control_cannot_access_business_tables(self):
        for product in audit.BUSINESS_TABLES:
            owner, runtime, _ = audit.CONTRACTS[product]
            table = audit.BUSINESS_TABLES[product].split()[0]
            fixture = {"roles":[{"name":r,"login":True,"unsafe":False,"schema_create":r==owner,"memberships":[]} for r in (owner,*runtime)],
                       "tables":[{"name":table,"owner":owner,"enabled":True,"forced":True,"policies":2,"direct_grants":[owner,runtime[1]]}]}
            self.assertEqual(audit.evaluate(product,"single",fixture,owner,runtime,[table])["status"],"PASS")
            fixture["tables"][0]["direct_grants"].append(runtime[0])
            self.assertEqual(audit.evaluate(product,"single",fixture,owner,runtime,[table])["status"],"FAIL")

    def test_booking_requires_actual_role_policy_and_definer_boundaries(self):
        owner,runtime,tables=audit.CONTRACTS["booking"]
        fixture={"legacy_disabled":True,"unsafe_definers":0,
                 "roles":[{"name":r,"login":True,"unsafe":False,"schema_create":r==owner,"memberships":[]}
                          for r in (owner,*runtime)],
                 "tables":[{"name":t,"owner":owner,"enabled":True,"forced":True,"policies":2,
                            "tenant_policy":True,"direct_grants":[owner,"booking_tenant"]} for t in tables]}
        def status():
            return audit.evaluate("booking","single",fixture,owner,runtime,tables)["status"]
        self.assertEqual(status(),"PASS")
        for target,key,bad in [(fixture,"legacy_disabled",False),(fixture,"unsafe_definers",1),
                               (fixture["tables"][0],"tenant_policy",False),
                               (fixture["tables"][0],"direct_grants",[*runtime])]:
            original=target[key]
            target[key]=bad
            self.assertEqual(status(),"FAIL")
            target[key]=original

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
