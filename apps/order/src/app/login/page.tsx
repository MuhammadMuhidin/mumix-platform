import "../components/password-recovery.css";
import SubmitButton from "../components/submit-button";
import SecurePasswordField from "../components/secure-password-field";
import {redirect} from "next/navigation";
import Link from "next/link";
import {identity} from "@/modules/auth/guards";
import {sessionToken,destination} from "@/shared/page-auth";
import {loginAction} from "../actions";
export default async function Login({searchParams}:{searchParams:Promise<{error?:string;area?:string;password?:string;email?:string}>}){
 const {error,area:requestedArea,password,email}=await searchParams;
 const area=requestedArea==="admin"?"admin":"customer";
 const actor=await identity(await sessionToken(area));
 if(actor&&!password&&!email&&(actor.role==="ADMIN")===(area==="admin"))redirect(destination(actor));
 return <div className="mumix-auth-wrap"><section className="mumix-auth-card"><div className="mumix-auth-heading"><span className="mumix-auth-icon"><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3"/></svg></span><p className="mumix-auth-eyebrow">MUMIX ORDER</p><h1>Masuk ke akun</h1><p className="mumix-auth-description">Kelola outlet atau layanan kasir Anda.</p></div>{error?<p role="alert" className="error">Kredensial tidak valid atau akses tidak tersedia.</p>:null}{password==="setup"&&<p role="status">Kata sandi berhasil diatur. Silakan masuk.</p>}{password==="changed"&&<p role="status">Kata sandi berhasil diperbarui. Silakan masuk kembali.</p>}{email==="setup"&&<p role="status">Email berhasil dikonfirmasi. Periksa email baru untuk mengatur kata sandi pertama.</p>}{email==="changed"&&<p role="status">Email berhasil dikonfirmasi. Silakan masuk menggunakan email baru dan kata sandi sebelumnya.</p>}<form className="stack" action={loginAction.bind(null,area)}><label className="label">Email atau nama pengguna<input name="username" autoComplete="username" required maxLength={120}/></label><SecurePasswordField label="Kata sandi" name="password" autoComplete="current-password" maxLength={128}/>{area==="customer"&&<Link href="/login/lupa-kata-sandi" className="mumix-auth-forgot">Lupa kata sandi?</Link>}<SubmitButton>Masuk</SubmitButton></form><Link href={area==="admin"?"/login":"/login?area=admin"}>{area==="admin"?"Masuk pelanggan":"Masuk admin"}</Link></section></div>;
}
