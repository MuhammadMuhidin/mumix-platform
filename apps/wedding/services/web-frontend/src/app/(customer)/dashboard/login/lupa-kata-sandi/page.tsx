import type { Metadata } from 'next';
import PasswordRecovery from '@/components/password-recovery';

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function Page() {
  return <PasswordRecovery mode="forgot" endpoint="/api/password-email/request" loginPath="/dashboard/login"
    forgotPath="/dashboard/login/lupa-kata-sandi" product="MUMIX WEDDING" wedding />;
}
