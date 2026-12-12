import Link from "next/link";
import {CashWorkspace} from "../workspace";
import { redirect } from "next/navigation";
import { sessionDashboard } from "@/shared/page-auth";
import { ActionForm, type Field } from "../../forms";

export default async function ChangePasswordPage(){
  const destination=await sessionDashboard("customer");
  if(!destination || destination==="/admin")redirect(destination??"/login?area=customer");
  const required=destination==="/dashboard/change-password";
  const fields:Field[]=[
    ...(!required?[{name:"current",label:"Kata sandi saat ini",type:"password" as const,autoComplete:"current-password",maxLength:256}]:[]),
    {name:"password",label:"Kata sandi baru",type:"password",autoComplete:"new-password",minLength:15,maxLength:128},
    {name:"confirmation",label:"Ulangi kata sandi",type:"password",autoComplete:"new-password",minLength:15,maxLength:128},
  ];
  const card=<div className="mumix-auth-wrap"><section className="mumix-auth-card"><div className="mumix-auth-heading"><h1>Ganti kata sandi</h1><p>{required?"Buat kata sandi baru untuk melanjutkan.":"Sesi lain akan berakhir setelah disimpan."} Gunakan minimal 15 karakter.</p></div>
    <ActionForm path="/api/auth/customer-password" label="Simpan kata sandi" login fixed={required?{current:""}:undefined} fields={fields}/>
    {required?<ActionForm path="/api/auth/logout" label="Keluar" logout/>:<Link className="mumix-auth-cancel" href="/dashboard">Batal</Link>}
  </section></div>;
 return required?card:<CashWorkspace>{card}</CashWorkspace>;
}
