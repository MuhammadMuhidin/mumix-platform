import Link from "next/link";
import Workspace from "../components/workspace";
import PasswordField from "../components/password-field";
import SubmitButton from "../components/submit-button";
import {Icon} from "../components/icons";
import {redirect} from "next/navigation";
import {identity} from "@/modules/auth/guards";
import {sessionToken,destination} from "@/shared/page-auth";
import {passwordAction,logoutAction} from "../actions";
import {accountUrl,ssoRequired} from "@/modules/auth/admin-sso.mjs";
export default async function ChangePassword({searchParams}:{searchParams:Promise<{error?:string;area?:string}>}){
 const {area}=await searchParams;
 if(area==="admin"&&ssoRequired()){
  const admin=await identity(await sessionToken(true));
  if(!admin||admin.role!=="ADMIN")redirect("/api/admin/sso/start");
  redirect(accountUrl());
 }
 const actor=await identity(await sessionToken());
 if(!actor)redirect("/login");
 if(actor.sso)redirect(accountUrl());
 const {error}=await searchParams;
 const card=<div className="mumix-auth-wrap"><section className="mumix-auth-card"><div className="mumix-auth-heading">{actor.must_change_password&&<span className="mumix-auth-icon"><Icon name="shield"/></span>}<h1>Ganti kata sandi</h1><p className="mumix-auth-description">{actor.must_change_password?"Buat kata sandi baru untuk melanjutkan. Gunakan minimal 15 karakter.":"Gunakan minimal 15 karakter. Sesi lain akan berakhir setelah disimpan."}</p></div>{error?<p role="alert" className="error">Kata sandi tidak valid atau tidak cocok.</p>:null}<form className="stack" action={passwordAction}>{!actor.must_change_password&&<PasswordField label="Kata sandi saat ini" name="current" autoComplete="current-password"/>}<PasswordField label="Kata sandi baru" name="password" minLength={15} autoComplete="new-password"/><PasswordField label="Ulangi kata sandi" name="confirmation" minLength={15} autoComplete="new-password"/><SubmitButton>Simpan kata sandi</SubmitButton></form>{actor.must_change_password?<form action={logoutAction.bind(null,false)}><button type="submit" className="secondary order-auth-logout">Keluar</button></form>:<Link className="mumix-auth-cancel" href={destination(actor)}>Batal</Link>}</section></div>;
 return actor.must_change_password?card:<Workspace role={actor.role} entitled={actor.entitled}>{card}</Workspace>;
}
