import { ActionForm } from "../forms";
import { redirect } from "next/navigation";
import { sessionDashboard } from "@/shared/page-auth";

export default async function Login() {
  const dashboard = await sessionDashboard();
  if (dashboard) redirect(dashboard);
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
        <details className="mumix-auth-activation">
          <summary>Gunakan kode aktivasi lama</summary>
          <p>Akun baru masuk menggunakan email dan kata sandi sementara. Bagian ini hanya untuk kode lama yang belum kedaluwarsa.</p>
          <ActionForm
            path="/api/auth/redeem"
            label="Tetapkan kata sandi"
            login
            fields={[
              {
                name: "credential",
                label: "Kode sekali pakai",
                autoComplete: "one-time-code",
              },
              {
                name: "password",
                label: "Kata sandi baru (minimal 15 karakter)",
                type: "password",
                autoComplete: "new-password",
                minLength: 15,
                maxLength: 128,
              },
              {name:'confirmation',label:'Ulangi kata sandi',type:'password',autoComplete:'new-password',minLength:15,maxLength:128},
            ]}
          />
        </details>
      </section>
    </div>
  );
}
