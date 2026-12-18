import PasswordRecovery from "../../components/password-recovery";

export const dynamic="force-dynamic";
export const metadata={robots:{index:false,follow:false}};
export default function Page(){
  return <PasswordRecovery mode="forgot" endpoint="/api/password-recovery" loginPath="/login"
    forgotPath="/login/lupa-kata-sandi" product="MUMIX RESERVASI" maxEmailLength={150}/>;
}
