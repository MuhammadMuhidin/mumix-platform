"""Fail closed on drift in the proposed import artifact, not a runtime MFA proof."""
import json
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]

def verify(r):
    assert r["realm"] == "mumix-admin"
    assert r["registrationAllowed"] is False and r["resetPasswordAllowed"] is False
    assert r["browserFlow"] == "mumix-admin-browser"
    assert r["otpPolicyType"] == "totp" and r["otpPolicyDigits"] == 6 and r["otpPolicyPeriod"] == 30
    assert r["otpPolicyCodeReusable"] is False
    assert r["ssoSessionMaxLifespan"] <= 28800 and r["accessTokenLifespan"] <= 300
    actions = {a["alias"]: a for a in r["requiredActions"]}
    for alias in ("CONFIGURE_TOTP", "CONFIGURE_RECOVERY_AUTHN_CODES"):
        assert actions[alias]["enabled"] and actions[alias]["defaultAction"]
    flows = {f["alias"]: f["authenticationExecutions"] for f in r["authenticationFlows"]}
    assert flows["mumix-admin-browser"] == [
        {"authenticator":"auth-cookie","authenticatorFlow":False,"requirement":"ALTERNATIVE","priority":10,"userSetupAllowed":False},
        {"flowAlias":"mumix-admin-credentials","authenticatorFlow":True,"requirement":"ALTERNATIVE","priority":20,"userSetupAllowed":False},
    ]
    assert [(e.get("authenticator", e.get("flowAlias")), e["requirement"]) for e in flows["mumix-admin-credentials"]] == [
        ("auth-username-password-form","REQUIRED"), ("mumix-admin-second-factor","REQUIRED")]
    assert [(e["authenticator"],e["requirement"]) for e in flows["mumix-admin-second-factor"]] == [
        ("auth-otp-form","ALTERNATIVE"), ("auth-recovery-authn-code-form","ALTERNATIVE")]
    assert {x["name"] for x in r["roles"]["realm"]} == {p+"-admin" for p in ("wedding","cash","order","booking")}
    assert len(r["clients"]) == 5
    for c in r["clients"]:
        p = c["clientId"].removeprefix("mumix-")
        assert p in ("wedding","cash","order","booking","portal")
        for field in ("enabled","publicClient","directAccessGrantsEnabled","implicitFlowEnabled","serviceAccountsEnabled","fullScopeAllowed"):
            assert c[field] is False
        assert c["standardFlowEnabled"] is True
        assert c["redirectUris"] == (["https://auth.mumix.biz.id/portal/callback"] if p == "portal" else [f"https://{p}.mumix.biz.id/api/admin/sso/callback"])
        assert c["webOrigins"] == [] and "secret" not in c
        assert c["attributes"]["pkce.code.challenge.method"] == "S256"
        if p != "portal":
            assert c["attributes"]["backchannel.logout.session.required"] == "true"
    assert len({c["clientId"] for c in r["clients"]}) == 5

if __name__ == "__main__":
    verify(json.loads((ROOT / "realm/mumix-admin-realm.json").read_text()))
    print("Static realm contract passed (runtime MFA not verified)")
