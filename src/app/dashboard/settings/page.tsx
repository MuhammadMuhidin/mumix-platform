import { protectedPage } from "@/shared/page-auth";
import { dashboard } from "@/modules/tenant/service";
import { config } from "@/shared/config";
import { ActionForm } from "@/app/forms";
import { CashNav } from "../navigation";
import { entitlementLabel } from "../overview";

export default async function Settings() {
  const { entitlement, profile } = await protectedPage(dashboard);
  const whatsapp = config().WHATSAPP_NUMBER;
  return (
    <>
      <CashNav current="settings" />
      <div className="page-heading">
        <h1>Pengaturan</h1>
      </div>
      <section>
        <h2>Langganan</h2>
        <p>
          Status <strong>{entitlementLabel[entitlement]}</strong>
        </p>
        {entitlement !== "ACTIVE" && (
          <p>
            {entitlement === "EXPIRED"
              ? "Anda masih dapat membaca data kas dan mengunduh laporan."
              : "Aktifkan langganan untuk mengelola kas."}
          </p>
        )}
        {whatsapp && (
          <a
            href={`https://wa.me/${whatsapp}?text=${encodeURIComponent("Saya ingin menanyakan langganan MUMIX CASH.")}`}
          >
            Hubungi admin via WhatsApp
          </a>
        )}
      </section>
      <section>
        <h2>Akun</h2>
        {profile && <p>{profile.name}</p>}
        <p>Hubungi admin untuk mereset kata sandi.</p>
        <ActionForm path="/api/auth/logout" label="Keluar" logout />
      </section>
    </>
  );
}
