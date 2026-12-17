import PasswordChangeCard from "../../components/password-change-card";
import Link from "next/link";
import {CashAdminWorkspace} from "../workspace";
import "../admin.css";
import { redirect } from "next/navigation";
import { sessionDashboard } from "@/shared/page-auth";
import { ActionForm } from "../../forms";

export default async function ChangePasswordPage(){
  const destination=await sessionDashboard("admin");
  if(destination!=="/admin")redirect(destination??"/login?area=admin");
  const card = <PasswordChangeCard><ActionForm path="/api/auth/change-password" label="Simpan kata sandi" login fields={[
      {name:"current",label:"Kata sandi saat ini",type:"password",autoComplete:"current-password",maxLength:256},
      {name:"password",label:"Kata sandi baru",type:"password",autoComplete:"new-password",minLength:15,maxLength:128},
      {name:"confirmation",label:"Ulangi kata sandi",type:"password",autoComplete:"new-password",minLength:15,maxLength:128},
    ]}/><Link className="mumix-auth-cancel" href="/admin">Batal</Link>
  </PasswordChangeCard>;
 return <CashAdminWorkspace>{card}</CashAdminWorkspace>;
}
