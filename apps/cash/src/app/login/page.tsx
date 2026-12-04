import { ActionForm } from "../forms";
import {cookies} from "next/headers";
import {TOTP_CHALLENGE} from "@/modules/auth/admin-totp";
import {tokenPattern} from "@/modules/auth/secrets";
import { redirect } from "next/navigation";
import { sessionDashboard } from "@/shared/page-auth";

export default async function Login() {
  const dashboard = await sessionDashboard();
  if (dashboard) redirect(dashboard);
  const challenge=(await cookies()).get(TOTP_CHALLENGE)?.value;
  if(challenge&&tokenPattern.test(challenge))return <div className="mumix-auth-wrap"><section className="mumix-auth-card"><div className="mumix-auth-heading"><h1>Verifikasi dua langkah</h1><p>Masukkan kode autentikator atau kode pemulihan.</p></div><ActionForm path="/api/auth/totp" login label="Verifikasi" fields={[{name:"code",label:"Kode verifikasi",maxLength:32,autoComplete:"one-time-code"}]}/><ActionForm path="/api/auth/logout" logout label="Kembali ke login"/></section></div>;
  return (
    <div className="mumix-auth-wrap">
      <section className="mumix-auth-card">
        <div className="mumix-auth-heading"><span className="mumix-auth-icon"><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3"/></svg></span><p className="mumix-auth-eyebrow">MUMIX CASH</p><h1>Masuk ke akun</h1><p className="mumix-auth-description">Kelola kas bersama melalui ruang kerja Anda.</p></div>
        <ActionForm
            path="/api/auth/login"
            label="Masuk"
            login
            fields={[
              {
                name: "email",
                label: "Email",
                type: "email",
                autoComplete: "username",
              },
              {
                name: "password",
                label: "Kata sandi",
                type: "password",
                autoComplete: "current-password",
              },
            ]}
          />
      </section>
    </div>
  );
}
