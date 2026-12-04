import Link from "next/link";
import {CashAdminWorkspace} from "../workspace";
import "../admin.css";
import { redirect } from "next/navigation";
import { adminTask } from "@/modules/auth/guards";
import { protectedPage,sessionDashboard } from "@/shared/page-auth";
import { ActionForm } from "../../forms";
import {ssoRequired,accountUrl} from "@/modules/auth/admin-sso.mjs";

export default async function ChangePasswordPage(){
  if(ssoRequired()) return protectedPage(async token=>{
    await adminTask(token, async ()=>null);
    redirect(accountUrl());
  }, true);
  const destination=await sessionDashboard();
  if(destination!=="/admin")redirect(destination??"/login");
  const card=<div className="mumix-auth-wrap"><section className="mumix-auth-card"><div className="mumix-auth-heading"><h1>Ganti kata sandi</h1><p>Gunakan minimal 15 karakter. Sesi lain akan berakhir setelah disimpan.</p></div>
    <ActionForm path="/api/auth/change-password" label="Simpan kata sandi" login fields={[
      {name:"current",label:"Kata sandi saat ini",type:"password",autoComplete:"current-password",maxLength:256},
      {name:"password",label:"Kata sandi baru",type:"password",autoComplete:"new-password",minLength:15,maxLength:128},
      {name:"confirmation",label:"Ulangi kata sandi",type:"password",autoComplete:"new-password",minLength:15,maxLength:128},
    ]}/><Link className="mumix-auth-cancel" href="/admin">Batal</Link>
  </section></div>;
 return <CashAdminWorkspace>{card}</CashAdminWorkspace>;
}
