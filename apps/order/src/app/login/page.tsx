import Link from "next/link";
import SubmitButton from "../components/submit-button";
import SecurePasswordField from "../components/secure-password-field";
import {redirect} from "next/navigation";
import {identity} from "@/modules/auth/guards";
import {sessionToken,destination} from "@/shared/page-auth";
import {loginAction} from "../actions";
import {ssoRequired} from "@/modules/auth/admin-sso.mjs";
export default async function Login({searchParams}:{searchParams:Promise<{error?:string}>}){
 const actor=await identity(await sessionToken());
 if(actor)redirect(destination(actor));
 const {error}=await searchParams;
 return <div className="mumix-auth-wrap"><section className="mumix-auth-card"><div className="mumix-auth-heading"><span className="mumix-auth-icon"><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3"/></svg></span><p className="mumix-auth-eyebrow">MUMIX ORDER</p><h1>Masuk ke akun</h1><p className="mumix-auth-description">Kelola outlet atau layanan kasir Anda.</p></div>{error?<p role="alert" className="error">Kredensial tidak valid atau akses tidak tersedia.</p>:null}<form className="stack" action={loginAction}><label className="label">Nama pengguna<input name="username" autoComplete="username" required maxLength={120}/></label><SecurePasswordField label="Kata sandi" name="password" autoComplete="current-password" maxLength={128}/><SubmitButton>Masuk</SubmitButton></form>{ssoRequired()&&<Link className="mumix-auth-cancel" href="/api/admin/sso/start" prefetch={false}>Masuk sebagai admin platform</Link>}</section></div>;
}
