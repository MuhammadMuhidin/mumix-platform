import Link from "next/link";
import { ActionForm } from "../forms";
import DashboardShell from "../components/dashboard-shell";
import {
  adminOverview,
  availablePlans,
  platformActivity,
  platformSummary,
} from "@/modules/customer-admin/service";
import { protectedPage } from "@/shared/page-auth";
import { config } from "@/shared/config";
import { formatMoney } from "@/modules/finance/input";
import { snapshotLabel } from "@/modules/report/labels";

const tabs = {
  ringkasan: "Ringkasan",
  pelanggan: "Pelanggan",
  paket: "Paket Langganan",
  langganan: "Langganan",
  monitoring: "Monitoring",
  pengaturan: "Pengaturan",
} as const;
type AdminTab = keyof typeof tabs;
const status: Record<string, string> = {
  ACTIVE: "Aktif",
  SUSPENDED: "Ditangguhkan",
  PENDING: "Menunggu aktivasi",
  EXPIRED: "Kedaluwarsa",
  REVOKED: "Dicabut",
};
const actions: Record<string, string> = {
  CUSTOMER_CREATED: "Akun pelanggan dibuat",
  CUSTOMER_RESET: "Kredensial pelanggan direset",
  CUSTOMER_SUSPEND: "Akun pelanggan ditangguhkan",
  CUSTOMER_RESTORE: "Akun pelanggan dipulihkan",
  PLAN_CREATED: "Paket dibuat",
  PLAN_UPDATED: "Paket diperbarui",
  SUBSCRIPTION_ACTIVATE: "Langganan diaktifkan",
  SUBSCRIPTION_RENEW: "Langganan diperpanjang",
  SUBSCRIPTION_REVOKE: "Langganan dicabut",
  ADMIN_BOOTSTRAP: "Akun admin disiapkan",
  ADMIN_RESET: "Kredensial admin direset",
  ADMIN_PASSWORD_CHANGED: "Kata sandi admin diubah",
};
const planFields = (plan?: {
  name: string;
  days: number;
  price: string;
  description: string;
  available: boolean;
}) => [
  { name: "name", label: "Nama paket", value: plan?.name },
  {
    name: "days",
    label: "Durasi (hari)",
    type: "number" as const,
    value: plan?.days.toString(),
  },
  { name: "price", label: "Harga (rupiah)", value: plan?.price },
  {
    name: "description",
    label: "Deskripsi paket (opsional, tampil di landing)",
    type: "textarea" as const,
    value: plan?.description,
    optional: true,
    maxLength: 200,
  },
  {
    name: "available",
    label: "Ketersediaan",
    type: "boolean" as const,
    value: String(plan?.available ?? true),
    options: [
      { value: "true", label: "Tersedia" },
      { value: "false", label: "Diarsipkan" },
    ],
  },
];

function navHref(tab: AdminTab, page?: number) {
  if (tab === "ringkasan") return "/admin";
  const query = new URLSearchParams({ bagian: tab });
  if (page && page > 1) query.set("page", String(page));
  return "/admin?" + query;
}

function Pagination({
  tab,
  page,
  hasNext,
}: {
  tab: AdminTab;
  page: number;
  hasNext: boolean;
}) {
  if (!hasNext && page === 1) return null;
  return (
    <nav className="cash-nav" aria-label="Halaman hasil">
      {page > 1 && <Link href={navHref(tab, page - 1)}>Sebelumnya</Link>}
      <span>Halaman {page}</span>
      {hasNext && <Link href={navHref(tab, page + 1)}>Berikutnya</Link>}
    </nav>
  );
}

export default async function Admin({ searchParams }: PageProps<"/admin">) {
  const params = await searchParams;
  const selected = typeof params.bagian === "string" ? params.bagian : "";
  const tab: AdminTab = Object.hasOwn(tabs, selected)
    ? (selected as AdminTab)
    : "ringkasan";
  const number = typeof params.page === "string" ? Number(params.page) : 1;
  const page = Math.floor(Math.min(100000, Math.max(1, number || 1)));
  return (
    <DashboardShell product="Cash" role="Administrator" navigation={<nav className="tabs" aria-label="Administrasi platform">
        {Object.entries(tabs).map(([key, label]) => (
          <Link
            key={key}
            href={navHref(key as AdminTab)}
            prefetch={false}
            aria-current={tab === key ? "page" : undefined}
          >
            {label}
          </Link>
        ))}
      </nav>} account={<><Link href="/admin/change-password">Kata sandi</Link><ActionForm path="/api/auth/logout" label="Keluar" logout/></>}>
      <div className="page-heading">
        {tab !== "ringkasan" && <p className="eyebrow">Administrasi</p>}
        <h1>{tab === "ringkasan" ? "Administrasi" : tabs[tab]}</h1>
        {tab === "ringkasan" && (
          <p>Kelola akun pelanggan, paket, dan masa aktif layanan.</p>
        )}
      </div>
      <AdminContent tab={tab} page={page} />
    </DashboardShell>
  );
}

async function AdminContent({ tab, page }: { tab: AdminTab; page: number }) {
  if (tab === "ringkasan") {
    const metrics = await protectedPage(platformSummary);
    return (
      <>
        <section className="overview-metrics">
          <h2>Ringkasan platform</h2>
          <dl className="cash-metrics">
            {[
              ["Pelanggan", metrics.customers],
              ["Langganan aktif", metrics.active],
              ["Langganan kedaluwarsa", metrics.expired],
              ["Akun ditangguhkan", metrics.suspended],
              ["Paket tersedia", metrics.plans],
            ].map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </section>
        <section>
          <h2>Pintasan admin</h2>
          <div className="actions">
            <Link className="button" href={navHref("pelanggan")}>
              Kelola pelanggan
            </Link>
            <Link className="button secondary" href={navHref("langganan")}>
              Kelola langganan
            </Link>
          </div>
        </section>
      </>
    );
  }
  if (tab === "monitoring") {
    const events = await protectedPage(platformActivity);
    return (
      <section>
        <h2>Aktivitas platform terbaru</h2>
        {events.length === 0 ? (
          <p className="empty">Belum ada aktivitas platform.</p>
        ) : (
          <ul className="transaction-list">
            {events.map((event) => (
              <li key={event.id} className="row">
                <strong>{actions[event.action] ?? "Perubahan platform"}</strong>
                <time dateTime={event.created_at.toISOString()}>
                  {snapshotLabel(event.created_at, "Asia/Jakarta")} WIB
                </time>
              </li>
            ))}
          </ul>
        )}
      </section>
    );
  }
  if (tab === "pengaturan") {
    await protectedPage(platformSummary);
    return (
      <>
        <section>
          <h2>Pemesanan langganan</h2>
          <p>
            Nomor WhatsApp {config().WHATSAPP_NUMBER ?? "belum dikonfigurasi."}
          </p>
          <p>
            Konfigurasi operator menentukan nomor yang digunakan oleh tautan
            pemesanan.
          </p>
        </section>
      </>
    );
  }
  const { customers, plans } = await protectedPage((token) =>
    adminOverview(
      token,
      tab === "paket" ? 1 : page,
      tab === "paket" ? page : 1,
    ),
  );
  if (tab === "paket")
    return (
      <>
        <section>
          <h2>Paket baru</h2>
          <ActionForm
            path="/api/admin/plans"
            label="Simpan paket"
            fields={planFields()}
          />
        </section>
        <section>
          <h2>Daftar paket</h2>
          {!plans.length && <p className="empty">Belum ada paket.</p>}
          {plans.map((p) => (
            <details key={p.id}>
              <summary>
                {p.name} · {formatMoney(p.price)} / {p.days} hari ·{" "}
                {p.available ? "Tersedia" : "Diarsipkan"}
              </summary>
              <ActionForm
                path="/api/admin/plans"
                label="Perbarui paket"
                fixed={{ id: p.id }}
                fields={planFields(p)}
              />
            </details>
          ))}
          <Pagination tab={tab} page={page} hasNext={plans.length === 50} />
        </section>
      </>
    );
  const options =
    tab === "langganan"
      ? (await protectedPage(availablePlans)).map((p) => ({
          value: p.id,
          label: p.name,
        }))
      : [];
  return (
    <>
      {tab === "pelanggan" && (
        <section>
          <h2>Buat akun pelanggan</h2>
          <ActionForm
            path="/api/admin/customers"
            label="Buat pelanggan"
            fields={[
              { name: "email", label: "Email pelanggan", type: "email" },
            ]}
          />
        </section>
      )}
      <section>
        <h2>
          {tab === "pelanggan" ? "Daftar pelanggan" : "Masa aktif pelanggan"}
        </h2>
        {!customers.length && <p className="empty">Belum ada pelanggan.</p>}
        {tab === "langganan" && !options.length && (
          <p className="notice">
            Tambahkan paket yang tersedia untuk mengaktifkan langganan.{" "}
            <Link href={navHref("paket")}>Buka paket</Link>
          </p>
        )}
        {customers.map((c) => (
          <details key={c.id}>
            <summary>
              {c.email} ·{" "}
              {status[tab === "pelanggan" ? c.status : c.entitlement]}
            </summary>
            {tab === "pelanggan" ? (
              <div className="actions details-actions">
                {c.status === "ACTIVE" && (
                  <ActionForm
                    path="/api/admin/accounts"
                    label="Reset kredensial"
                    fixed={{ customerId: c.id, action: "RESET" }}
                    confirmText="Semua sesi aktif akan dicabut dan kode baru diterbitkan."
                  />
                )}
                <ActionForm
                  path="/api/admin/accounts"
                  label={
                    c.status === "ACTIVE" ? "Tangguhkan akun" : "Pulihkan akun"
                  }
                  fixed={{
                    customerId: c.id,
                    action: c.status === "ACTIVE" ? "SUSPEND" : "RESTORE",
                  }}
                  confirmText={
                    c.status === "ACTIVE"
                      ? "Sesi pelanggan akan dicabut dan portal publik akan ditutup."
                      : "Pelanggan dapat masuk kembali. Portal mengikuti masa aktif langganan."
                  }
                />
              </div>
            ) : (
              <>
                {c.endsAt && (
                  <p>
                    Akhir masa aktif {snapshotLabel(c.endsAt, "Asia/Jakarta")}{" "}
                    WIB
                  </p>
                )}
                {options.length > 0 && c.status === "ACTIVE" && (
                  <ActionForm
                    path="/api/admin/subscriptions"
                    label={
                      ["PENDING", "REVOKED"].includes(c.entitlement)
                        ? "Aktifkan"
                        : "Perpanjang"
                    }
                    fields={[
                      { name: "planId", label: "Paket langganan", options },
                    ]}
                    fixed={{
                      customerId: c.id,
                      action: ["PENDING", "REVOKED"].includes(c.entitlement)
                        ? "ACTIVATE"
                        : "RENEW",
                      ...(c.endsAt &&
                      ["ACTIVE", "EXPIRED"].includes(c.entitlement)
                        ? { expectedEnd: c.endsAt.toISOString() }
                        : {}),
                    }}
                    confirmText="Terapkan masa aktif sesuai paket terpilih?"
                  />
                )}
                {["ACTIVE", "EXPIRED"].includes(c.entitlement) && (
                  <ActionForm
                    path="/api/admin/subscriptions"
                    label="Cabut langganan"
                    fixed={{ customerId: c.id, action: "REVOKE" }}
                    confirmText="Akses kas dan portal publik pelanggan akan ditutup."
                  />
                )}
              </>
            )}
          </details>
        ))}
        <Pagination tab={tab} page={page} hasNext={customers.length === 50} />
      </section>
    </>
  );
}
