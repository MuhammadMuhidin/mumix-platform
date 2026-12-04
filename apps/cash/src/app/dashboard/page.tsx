import Link from "next/link";
import { dashboard } from "@/modules/tenant/service";
import { protectedPage, sessionDashboard } from "@/shared/page-auth";
import { redirect } from "next/navigation";
import { CashOverview, entitlementLabel } from "./overview";
import { CashWorkspace } from "./workspace";

export default async function Dashboard() {
  const destination=await sessionDashboard();
  if(destination!=="/dashboard")redirect(destination??"/login");
  const { entitlement, profile } = await protectedPage(dashboard);
  const active = entitlement === "ACTIVE";
  return (
    <CashWorkspace>
      <div className="row page-heading">
        <div>
          <p className="eyebrow">Ringkasan</p>
          <h1>{profile?.name ?? "Kas saya"}</h1>
        </div>
        <Link href="/dashboard/settings" className="badge">
          {entitlementLabel[entitlement]}
        </Link>
      </div>
      {(active || entitlement === "EXPIRED") && <CashOverview active={active} />}
      {!active && (
        <p className="notice">
          {entitlement === "EXPIRED"
            ? "Langganan berakhir. Data kas dan laporan masih dapat dibaca."
            : "Hubungi admin MUMIX untuk mengaktifkan kembali akses kas."}
        </p>
      )}
    </CashWorkspace>
  );
}
