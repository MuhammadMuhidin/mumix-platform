import { ActionForm } from "../forms";
import { redirect } from "next/navigation";
import Link from "next/link";
import "../components/password-recovery.css";
import { sessionDashboard } from "@/shared/page-auth";

export default async function Login({ searchParams }: PageProps<"/login">) {
  const query = await searchParams;
  const area = query.area === "admin" ? "admin" : "customer";
  const dashboard = await sessionDashboard(area);
  if (dashboard && !query.password && !query.email) redirect(dashboard);
  return (
    <div className="mumix-auth-wrap">
      <section className="mumix-auth-card">
        <div className="mumix-auth-heading"><span className="mumix-auth-icon"><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3"/></svg></span><p className="mumix-auth-eyebrow">MUMIX CASH</p><h1>Masuk ke akun</h1><p className="mumix-auth-description">Kelola kas bersama melalui ruang kerja Anda.</p></div>
        {query.password === "setup" && <p role="status">Kata sandi berhasil diatur. Silakan masuk.</p>}
        {query.password === "changed" && <p role="status">Kata sandi berhasil diperbarui. Silakan masuk kembali.</p>}
        {query.email === "setup" && <p role="status">Email berhasil dikonfirmasi. Periksa email baru untuk mengatur kata sandi pertama.</p>}
        {query.email === "changed" && <p role="status">Email berhasil dikonfirmasi. Silakan masuk menggunakan email baru dan kata sandi sebelumnya.</p>}
        <ActionForm
            path="/api/auth/login"
            label="Masuk"
            login
            fixed={{area}}
            afterFields={area === "customer" && <Link className="mumix-auth-forgot" href="/login/lupa-kata-sandi">Lupa kata sandi?</Link>}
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
        <Link href={area === "admin" ? "/login" : "/login?area=admin"}>{area === "admin" ? "Masuk pelanggan" : "Masuk admin"}</Link>
      </section>
    </div>
  );
}
