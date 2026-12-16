import PasswordRecovery from '../../components/password-recovery';

export default function ConfirmEmailPage() {
  return <PasswordRecovery mode="confirm-email" endpoint="/api/password-recovery" loginPath="/login"
    forgotPath="/login/lupa-kata-sandi" product="MUMIX RESERVASI" />;
}
