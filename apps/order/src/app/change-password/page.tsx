import PasswordField from "../components/password-field";
import SubmitButton from "../components/submit-button";
import {Icon} from "../components/icons";
import {redirect} from "next/navigation";
import {identity} from "@/modules/auth/guards";
import {sessionToken} from "@/shared/page-auth";
import {passwordAction,logoutAction} from "../actions";
export default async function ChangePassword({searchParams}:{searchParams:Promise<{error?:string}>}){
 if(!await identity(await sessionToken()))redirect("/login");
 const {error}=await searchParams;
 return <div className="auth-wrap"><section className="panel auth-card"><div className="auth-heading"><span className="icon-tile"><Icon name="shield"/></span><h1>Ganti kata sandi</h1><p className="muted">Gunakan minimal 15 karakter.</p></div>{error?<p role="alert" className="error">Kata sandi tidak valid atau tidak cocok.</p>:null}<form className="stack" action={passwordAction}><PasswordField label="Kata sandi saat ini" name="current" autoComplete="current-password"/><PasswordField label="Kata sandi baru" name="password" minLength={15} autoComplete="new-password"/><PasswordField label="Ulangi kata sandi" name="confirmation" minLength={15} autoComplete="new-password"/><SubmitButton>Simpan kata sandi</SubmitButton></form><form action={logoutAction}><button type="submit" className="secondary">Keluar</button></form></section></div>;
}
