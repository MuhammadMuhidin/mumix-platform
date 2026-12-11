"use client";

import PasswordRecovery from '../components/password-recovery';
import { submitWithCsrf } from '../submit';

export function CashPasswordRecovery({ mode }: { mode: 'forgot' | 'change' | 'confirm-email' }) {
  return <PasswordRecovery mode={mode} endpoint={`/api/auth/password-email/${mode === 'forgot' ? 'request' : mode}`}
    loginPath="/login" forgotPath="/login/lupa-kata-sandi" product="MUMIX CASH" request={submitWithCsrf} />;
}
