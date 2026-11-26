import Link from "next/link";
import { ActionForm } from "../forms";
import { adminOverview } from "@/modules/customer-admin/service";
import { protectedPage } from "@/shared/page-auth";
const planFields = (plan?: {
  name: string;
  days: number;
  price: string;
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
export default async function Admin({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; plans?: string }>;
}) {
  const params = await searchParams;
  const number = (v?: string) =>
    Math.floor(Math.min(100000, Math.max(1, Number(v) || 1)));
  const page = number(params.page),
    planPage = number(params.plans);
  const { customers, plans } = await protectedPage((t) =>
    adminOverview(t, page, planPage),
  );
  const options = plans
    .filter((p) => p.available)
    .map((p) => ({ value: p.id, label: p.name }));
  return (
    <>
      <div className="row">
        <h1>Administrasi</h1>
        <ActionForm path="/api/auth/logout" label="Keluar" logout />
      </div>
      <div className="grid">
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
        <section>
          <h2>Paket baru</h2>
          <ActionForm
            path="/api/admin/plans"
            label="Simpan paket"
            fields={planFields()}
          />
        </section>
      </div>
      <section>
        <h2>Pelanggan</h2>
        {!customers.length && <p>Belum ada pelanggan.</p>}
        {customers.map((c) => (
          <details key={c.id}>
            <summary>
              {c.email} · {c.status} · {c.entitlement}
            </summary>
            {c.endsAt && (
              <p>
                Akhir masa aktif{" "}
                {c.endsAt.toLocaleString("id-ID", { timeZone: "Asia/Jakarta" })}{" "}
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
                fields={[{ name: "planId", label: "Paket langganan", options }]}
                fixed={{
                  customerId: c.id,
                  action: ["PENDING", "REVOKED"].includes(c.entitlement)
                    ? "ACTIVATE"
                    : "RENEW",
                  ...((c.entitlement === "ACTIVE" ||
                    c.entitlement === "EXPIRED") &&
                  c.endsAt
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
                confirmText="Cabut akses tulis dan publikasi pelanggan ini?"
              />
            )}
            {c.status === "ACTIVE" && (
              <ActionForm
                path="/api/admin/accounts"
                label="Reset kredensial"
                fixed={{ customerId: c.id, action: "RESET" }}
                confirmText="Cabut semua sesi dan terbitkan kode baru?"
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
              confirmText="Ubah status akun pelanggan ini?"
            />
          </details>
        ))}
      </section>
      <section>
        <h2>Daftar paket</h2>
        {!plans.length && <p>Belum ada paket.</p>}
        {plans.map((p) => (
          <details key={p.id}>
            <summary>{p.name}</summary>
            <ActionForm
              path="/api/admin/plans"
              label="Perbarui paket"
              fixed={{ id: p.id }}
              fields={planFields(p)}
            />
          </details>
        ))}
      </section>
      <nav>
        {page > 1 && (
          <Link href={`?page=${page - 1}&plans=${planPage}`}>
            Pelanggan sebelumnya
          </Link>
        )}
        {customers.length === 50 && (
          <Link href={`?page=${page + 1}&plans=${planPage}`}>
            Pelanggan berikutnya
          </Link>
        )}
        {planPage > 1 && (
          <Link href={`?page=${page}&plans=${planPage - 1}`}>
            Paket sebelumnya
          </Link>
        )}
        {plans.length === 50 && (
          <Link href={`?page=${page}&plans=${planPage + 1}`}>
            Paket berikutnya
          </Link>
        )}
      </nav>
    </>
  );
}
