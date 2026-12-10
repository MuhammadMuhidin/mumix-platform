import type { Metadata } from 'next';
import PasswordRecovery from '@/components/password-recovery';

// Recovery pages must render per request to match the proxy's CSP nonce.
export const dynamic = 'force-dynamic';
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function Page() {
  return <PasswordRecovery mode="forgot" endpoint="/api/password-email/request" loginPath="/dashboard/login"
    forgotPath="/dashboard/login/lupa-kata-sandi" product="MUMIX WEDDING" wedding />;
}
