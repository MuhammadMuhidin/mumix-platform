import TrialSignup from "../components/trial-signup";
export const dynamic="force-dynamic";
export const metadata={robots:{index:false,follow:false}};
export default function SignupPage(){
 return <TrialSignup product="MUMIX RESTO" endpoint="/api/signup" loginPath="/login" dashboardPath="/dashboard" nameLabel="Nama outlet"/>;
}
