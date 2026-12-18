import PasswordChangeCard from "../components/password-change-card";
import Link from "next/link";
import Workspace from "../components/workspace";
import PasswordField from "../components/password-field";
import SubmitButton from "../components/submit-button";
import {redirect} from "next/navigation";
import {identity} from "@/modules/auth/guards";
import {sessionToken,destination} from "@/shared/page-auth";
import {passwordAction,logoutAction} from "../actions";
export default async function ChangePassword({searchParams}:{searchParams:Promise<{error?:string;area?:string}>}){
 const {error,area:requestedArea}=await searchParams;
 const area=requestedArea==="admin"?"admin":"customer";
 const actor=await identity(await sessionToken(area));
 if(!actor||(actor.role==="ADMIN")!==(area==="admin"))redirect(area==="admin"?"/login?area=admin":"/login");
 const card=<PasswordChangeCard requiredChange={actor.must_change_password} relogin={actor.role==="OWNER"} error={Boolean(error)}><form className="stack" action={passwordAction.bind(null,area)}>{!actor.must_change_password&&<PasswordField label="Kata sandi saat ini" name="current" autoComplete="current-password"/>}<PasswordField label="Kata sandi baru" name="password" minLength={15} autoComplete="new-password"/><PasswordField label="Ulangi kata sandi" name="confirmation" minLength={15} autoComplete="new-password"/><SubmitButton pendingLabel="Memproses…">Simpan kata sandi</SubmitButton></form>{actor.must_change_password?<form action={logoutAction.bind(null,area)}><button type="submit" className="secondary order-auth-logout">Keluar</button></form>:<Link className="mumix-auth-cancel" href={destination(actor)}>Batal</Link>}</PasswordChangeCard>;
 return actor.must_change_password?card:<Workspace role={actor.role} entitled={actor.entitled}>{card}</Workspace>;
}
