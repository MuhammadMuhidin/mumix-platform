import {customerSubscription} from "@/modules/finance/customer-experience";
import {snapshotLabel} from "@/modules/report/labels";
import {CustomerModal} from "../customer-controls";
import {ActionForm} from "@/app/forms";
import { protectedPage } from "@/shared/page-auth";
import { dashboard } from "@/modules/tenant/service";
import { config } from "@/shared/config";
import { CashWorkspace } from "../workspace";
import { entitlementLabel } from "../overview";

export default async function Settings() {
  const { entitlement, profile } = await protectedPage(dashboard);
  const subscription=await protectedPage(customerSubscription);
  const remaining=subscription?.endsAt?Math.max(0,Math.ceil((subscription.endsAt.getTime()-Date.now())/86400000)):0;
  const whatsapp = config().WHATSAPP_NUMBER;
  return (
    <CashWorkspace current="settings">
      <div className="page-heading">
        <h1>Pengaturan</h1>
      </div>
      <section>
        <h2>Langganan</h2>
        <p>
          Status <strong>{entitlementLabel[entitlement]}</strong>
        </p>
        <dl className="cash-customer-account-data"><div><dt>Paket terakhir</dt><dd>{subscription?.plan??"Belum ada paket"}</dd></div><div><dt>Berakhir</dt><dd>{subscription?.endsAt?snapshotLabel(subscription.endsAt,"Asia/Jakarta")+" WIB":"—"}</dd></div>{entitlement==="ACTIVE"&&<div><dt>Sisa masa aktif</dt><dd>{remaining} hari</dd></div>}</dl>
        {entitlement !== "ACTIVE" && (
          <p>
            {entitlement === "EXPIRED"
              ? "Anda masih dapat membaca data kas dan mengunduh laporan."
              : "Aktifkan langganan untuk mengelola kas."}
          </p>
        )}
        {whatsapp && (
          <a
            href={`https://wa.me/${whatsapp}?text=${encodeURIComponent("Saya ingin memperpanjang atau mengaktifkan langganan MUMIX CASH.")}`}
          >
            Perpanjang atau aktifkan via WhatsApp
          </a>
        )}
      </section>
      {profile?.status === "PUBLISHED" && entitlement === "ACTIVE" && <section><h2>Pengingat pembayaran</h2><p>Bagikan pengingat iuran ke grup atau anggota. Pesan dapat disesuaikan di WhatsApp sebelum dikirim.</p><a href={"https://wa.me/?text="+encodeURIComponent("Pengingat iuran "+profile.name+". Silakan periksa tagihan dan kirim bukti pembayaran melalui "+new URL("/member/"+profile.slug,config().APP_ORIGIN).href)} target="_blank" rel="noopener noreferrer">Bagikan pengingat melalui WhatsApp</a></section>}
      <section>
        <h2>Akun</h2>
        {profile && <p>{profile.name}</p>}
        <p>{subscription?.email}</p><CustomerModal label="Ganti kata sandi" tone="primary"><p>Gunakan minimal 15 karakter. Sesi lain akan berakhir setelah disimpan.</p><ActionForm path="/api/auth/customer-password" label="Simpan kata sandi" login fields={[{name:"current",label:"Kata sandi saat ini",type:"password",autoComplete:"current-password",maxLength:256},{name:"password",label:"Kata sandi baru",type:"password",autoComplete:"new-password",minLength:15,maxLength:256},{name:"confirmation",label:"Ulangi kata sandi",type:"password",autoComplete:"new-password",minLength:15,maxLength:256}]}/></CustomerModal><p className="muted">Jika kehilangan akses, hubungi admin untuk reset kredensial.</p>
      </section>
    </CashWorkspace>
  );
}
