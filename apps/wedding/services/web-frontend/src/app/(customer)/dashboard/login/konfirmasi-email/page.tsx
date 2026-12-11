import PasswordRecovery from '@/components/password-recovery';

export default function ConfirmEmailPage() {
  return <PasswordRecovery mode="confirm-email" endpoint="/api/password-email/confirm-email" loginPath="/dashboard/login"
    forgotPath="/dashboard/login/lupa-kata-sandi" product="MUMIX WEDDING" wedding />;
}
