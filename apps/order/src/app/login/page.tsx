import LoginShell from "../components/login-shell";
import "../components/password-recovery.css";
import SubmitButton from "../components/submit-button";
import SecurePasswordField from "../components/secure-password-field";
import {redirect} from "next/navigation";
import Link from "next/link";
import {identity} from "@/modules/auth/guards";
import {sessionToken,destination} from "@/shared/page-auth";
import {loginAction} from "../actions";
import {signupEnabled} from "@/modules/auth/signup";
export default async function Login({searchParams}:{searchParams:Promise<{error?:string;area?:string;password?:string;email?:string}>}){
 const {error,area:requestedArea,password,email}=await searchParams;
 const area=requestedArea==="admin"?"admin":"customer";
 const actor=await identity(await sessionToken(area));
 if(actor&&!error&&!password&&!email&&(actor.role==="ADMIN")===(area==="admin"))redirect(destination(actor));
 const enabled=area==="customer"&&await signupEnabled();
 return <LoginShell product="MUMIX RESTO" description="Kelola outlet atau layanan kasir Anda." password={password} email={email} error={error}><form className="stack" action={loginAction}><label className="label">Email atau nama pengguna<input name="username" autoComplete="username" required maxLength={120}/></label><SecurePasswordField label="Kata sandi" name="password" autoComplete="current-password" maxLength={128}/><Link href="/login/lupa-kata-sandi" className="mumix-auth-forgot">Lupa kata sandi?</Link><SubmitButton pendingLabel="Memproses…">Masuk</SubmitButton></form>{enabled&&<Link href="/register">Coba gratis 30 hari</Link>}</LoginShell>;
}
