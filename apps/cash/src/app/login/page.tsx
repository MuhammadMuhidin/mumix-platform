import LoginShell from "../components/login-shell";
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
    <LoginShell product="MUMIX CASH" description="Kelola kas bersama melalui ruang kerja Anda." password={query.password} email={query.email}>
        <ActionForm
            path="/api/auth/login"
            label="Masuk"
            login
            afterFields={<Link className="mumix-auth-forgot" href="/login/lupa-kata-sandi">Lupa kata sandi?</Link>}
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
    </LoginShell>
  );
}
