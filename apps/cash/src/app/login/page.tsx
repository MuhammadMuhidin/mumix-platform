import { ActionForm } from "../forms";
import { redirect } from "next/navigation";
import { sessionDashboard } from "@/shared/page-auth";

export default async function Login() {
  const dashboard = await sessionDashboard();
  if (dashboard) redirect(dashboard);
  return (
    <div className="auth-page">
      <div className="auth-heading">
        <p className="eyebrow">MUMIX CASH</p>
        <h1>Masuk ke akun</h1>
        <p>Kelola kas bersama melalui ruang kerja Anda.</p>
      </div>
      <div className="grid">
        <section>
          <h2>Masuk</h2>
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
        <section>
          <h2>Aktivasi atau reset</h2>
          <p>Gunakan kode pribadi dari admin untuk menetapkan kata sandi.</p>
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
              },
            ]}
          />
        </section>
      </div>
    </div>
  );
}
