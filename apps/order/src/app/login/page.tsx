import SubmitButton from "../components/submit-button";
import SecurePasswordField from "../components/secure-password-field";
import {redirect} from "next/navigation";
import {identity} from "@/modules/auth/guards";
import {sessionToken,destination} from "@/shared/page-auth";
import {loginAction,verifyTotpAction,logoutAction} from "../actions";
import {cookies} from "next/headers";
import {TOTP_CHALLENGE} from "@/modules/auth/admin-totp";
import {tokenPattern} from "@/modules/auth/secrets";
export default async function Login({searchParams}:{searchParams:Promise<{error?:string}>}){
 const actor=await identity(await sessionToken());
 if(actor)redirect(destination(actor));
 const {error}=await searchParams;
 const challenge=(await cookies()).get(TOTP_CHALLENGE)?.value;
 if(challenge&&tokenPattern.test(challenge))return <div className="mumix-auth-wrap"><section className="mumix-auth-card"><div className="mumix-auth-heading"><h1>Verifikasi dua langkah</h1><p>Masukkan kode autentikator atau kode pemulihan.</p></div>{error?<p role="alert" className="error">Verifikasi gagal atau kedaluwarsa.</p>:null}<form className="stack" action={verifyTotpAction}><label className="label">Kode verifikasi<input name="code" autoComplete="one-time-code" pattern="([0-9]{6}|[0-9a-fA-F]{32})" maxLength={32} required/></label><SubmitButton>Verifikasi</SubmitButton></form><form action={logoutAction}><SubmitButton className="secondary">Kembali ke login</SubmitButton></form></section></div>;
 return <div className="mumix-auth-wrap"><section className="mumix-auth-card"><div className="mumix-auth-heading"><span className="mumix-auth-icon"><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3"/></svg></span><p className="mumix-auth-eyebrow">MUMIX ORDER</p><h1>Masuk ke akun</h1><p className="mumix-auth-description">Kelola outlet atau layanan kasir Anda.</p></div>{error?<p role="alert" className="error">Kredensial tidak valid atau akses tidak tersedia.</p>:null}<form className="stack" action={loginAction}><label className="label">Nama pengguna<input name="username" autoComplete="username" required maxLength={120}/></label><SecurePasswordField label="Kata sandi" name="password" autoComplete="current-password" maxLength={128}/><SubmitButton>Masuk</SubmitButton></form></section></div>;
}
