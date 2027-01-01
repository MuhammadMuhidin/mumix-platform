"use client";

import TrialSignup from "../components/trial-signup";
import { submitWithCsrf } from "../submit";

export function CashTrialSignup() {
  return <TrialSignup product="MUMIX KAS" endpoint="/api/auth/signup" loginPath="/login"
    dashboardPath="/dashboard" maxEmailLength={254} request={submitWithCsrf} />;
}
