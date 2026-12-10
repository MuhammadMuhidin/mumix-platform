"use client";

import PasswordRecovery from '../components/password-recovery';
import { submitWithCsrf } from '../submit';

export function CashPasswordRecovery({ mode }: { mode: 'forgot' | 'change' }) {
  return <PasswordRecovery mode={mode} endpoint={`/api/auth/password-email/${mode === 'forgot' ? 'request' : 'change'}`}
    loginPath="/login" forgotPath="/login/lupa-kata-sandi" product="MUMIX CASH" request={submitWithCsrf} />;
}
