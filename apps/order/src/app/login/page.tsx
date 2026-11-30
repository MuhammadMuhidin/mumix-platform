import {redirect} from "next/navigation";
import {identity} from "@/modules/auth/guards";
import {sessionToken,destination} from "@/shared/page-auth";
import {loginAction} from "../actions";
export default async function Login({searchParams}:{searchParams:Promise<{error?:string}>}){
 const actor=await identity(await sessionToken());
 if(actor)redirect(destination(actor));
 const {error}=await searchParams;
 return <section className="panel narrow"><h1>Masuk ke akun</h1><p className="muted">Kelola outlet atau layanan kasir Anda.</p>{error?<p role="alert" className="error">Kredensial tidak valid atau akses tidak tersedia.</p>:null}<form className="stack" action={loginAction}><label className="label">Username<input name="username" autoComplete="username" required maxLength={120}/></label><label className="label">Kata sandi<input type="password" name="password" autoComplete="current-password" required maxLength={128}/></label><button type="submit">Masuk</button></form></section>;
}
