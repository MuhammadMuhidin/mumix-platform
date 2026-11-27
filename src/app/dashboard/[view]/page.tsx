import { notFound } from "next/navigation";
import Link from "next/link";
import { protectedPage } from "@/shared/page-auth";
import { formatMoney, listInput, views } from "@/modules/finance/input";
import { listFinance, invoiceYear } from "@/modules/finance/queries";
import { reconcilePayments } from "@/modules/finance/reconciliation";
import { CashNav, titles } from "../navigation";
import { CreateCommand, RowActions, PayInvoices } from "../commands";

const labels: Record<string, string> = {
  PAYMENT: "Pembayaran iuran",
  PAID: "Lunas",
  CASH: "Tunai",
  TRANSFER: "Transfer",
  PENDING: "Menunggu verifikasi",
  APPROVED: "Disetujui",
  REJECTED: "Ditolak",
  OPENING: "Saldo awal",
  DIRECT: "Transaksi langsung",
  REVERSAL: "Reversal",
  INCOME: "Pemasukan",
  EXPENSE: "Pengeluaran",
  ACTIVE: "Aktif",
  INACTIVE: "Nonaktif",
  UPCOMING: "Belum bergabung",
  ARCHIVED: "Diarsipkan",
  MONTHLY: "Bulanan",
  ONCE: "Sekali bayar",
  OVERDUE: "Menunggak",
  UNPAID: "Belum jatuh tempo",
};
const eventNames: Record<string, string> = {
  "payments.INSERT": "Pembayaran dicatat",
  "invoices.UPDATE": "Status pelunasan diubah",
  PROOF_SUBMITTED: "Bukti diterima",
  PROOF_APPROVED: "Bukti disetujui",
  PROOF_REJECTED: "Bukti ditolak",
  PROOF_TOKEN_INSERT: "Kode unggah diterbitkan",
  PROOF_TOKEN_UPDATE: "Kode unggah dicabut",
  "members.INSERT": "Anggota ditambahkan",
  "members.UPDATE": "Identitas anggota diubah",
  "memberships.INSERT": "Masa keanggotaan dimulai",
  "memberships.UPDATE": "Akhir masa keanggotaan dicatat",
  "categories.INSERT": "Kategori ditambahkan",
  "categories.UPDATE": "Kategori diubah",
  "contribution_types.INSERT": "Jenis iuran ditambahkan",
  "contribution_rates.INSERT": "Tarif iuran ditetapkan",
  "invoices.INSERT": "Tagihan dibuat",
  "ledger_entries.INSERT": "Entri ledger dicatat",
  "receipts.INSERT": "Lampiran disiapkan",
  "receipts.UPDATE": "Lampiran tersimpan",
  PORTAL_SAVE: "Identitas kas disimpan",
  PORTAL_PUBLISH: "Portal dipublikasikan",
  PORTAL_ARCHIVE: "Portal diarsipkan",
};
const filters = {
  ledger: ["INCOME", "EXPENSE"],
  members: ["ACTIVE", "INACTIVE", "UPCOMING"],
  categories: ["INCOME", "EXPENSE", "ARCHIVED"],
  contributions: ["MONTHLY", "ONCE"],
  rates: ["MONTHLY", "ONCE"],
  invoices: ["OVERDUE", "UNPAID", "PAID"],
  payments: ["CASH", "TRANSFER"],
  proofs: ["PENDING", "APPROVED", "REJECTED"],
  activity: [],
};
export default async function FinancePage(
  props: PageProps<"/dashboard/[view]">,
) {
  const { view: slug } = await props.params;
  if (!views.some((v) => v === slug)) notFound();
  const validated = listInput.safeParse({
    ...(await props.searchParams),
    view: slug,
  });
  if (!validated.success) notFound();
  const query = validated.data,
    { view } = query;
  const { rows, writable, today, hasNext } = await protectedPage((token) =>
    listFinance(token, query),
  );
  const reconciliation =
    view === "payments" ? await protectedPage(reconcilePayments) : null;
  const months =
    view === "invoices"
      ? await protectedPage((token) => invoiceYear(token, query.period))
      : null;
  function href(page: number) {
    return (
      "/dashboard/" +
      view +
      "?" +
      new URLSearchParams({
        page: String(page),
        q: query.q,
        sort: query.sort,
        filter: query.filter,
        period: query.period,
        limit: String(query.limit),
      })
    );
  }
  return (
    <>
      <CashNav current={view} />
      <h1>{titles[view]}</h1>
      {writable && <CreateCommand view={view} today={today} />}
      <section>
        <form className="cash-filter" method="get">
          <label>
            Cari
            <input name="q" defaultValue={query.q} maxLength={100} />
          </label>
          {filters[view].length > 0 && (
            <label>
              Status atau jenis
              <select name="filter" defaultValue={query.filter}>
                <option value="">Semua</option>
                {filters[view].map((s) => (
                  <option value={s} key={s}>
                    {labels[s]}
                  </option>
                ))}
              </select>
            </label>
          )}
          {["rates", "ledger", "invoices", "activity"].includes(view) && (
            <label>
              Bulan
              <input type="month" name="period" defaultValue={query.period} />
            </label>
          )}
          <label>
            Urutan
            <select name="sort" defaultValue={query.sort}>
              <option value="asc">Menaik</option>
              <option value="desc">Menurun</option>
            </select>
          </label>
          <button>Terapkan</button>
        </form>
      </section>
      {view === "invoices" && writable && (
        <PayInvoices rows={rows} today={today} />
      )}
      {view === "payments" && (
        <Link href="/dashboard/invoices">
          Pilih tagihan untuk mencatat pembayaran
        </Link>
      )}
      {reconciliation && (
        <details>
          <summary>Rekonsiliasi · {reconciliation.count} selisih</summary>
          <p>
            {reconciliation.count === 0
              ? "Seluruh pembayaran sesuai dengan alokasi, tagihan, dan ledger."
              : "Periksa pembayaran yang berselisih."}
          </p>
          {reconciliation.count > 0 && (
            <a href="/api/customer/reconciliation">Lihat rincian selisih</a>
          )}
        </details>
      )}
      {months && (
        <details>
          <summary>
            Rekap tagihan seluruh kas · {months[0].period.slice(0, 4)}
          </summary>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Bulan</th>
                  <th>Tagihan</th>
                  <th>Nominal</th>
                  <th>Menunggak per {today}</th>
                </tr>
              </thead>
              <tbody>
                {months.map((m) => (
                  <tr key={m.period}>
                    <th scope="row">{m.period}</th>
                    <td>{m.count}</td>
                    <td>{formatMoney(m.amount)}</td>
                    <td>{formatMoney(m.overdue)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
      {rows.length === 0 && <p>Tidak ada data yang sesuai.</p>}
      {rows.map((r) => (
        <article key={r.id}>
          <div className="row">
            <h2>
              {view === "activity" ? (eventNames[r.label] ?? r.label) : r.label}
            </h2>
            {r.amount && <strong>{formatMoney(r.amount)}</strong>}
          </div>
          <p>
            {[
              labels[r.kind ?? ""],
              r.detail !== r.status && (labels[r.detail] ?? r.detail),
              labels[r.status],
              r.day,
              r.inactive && "Nonaktif sejak " + r.inactive,
              r.reversed && "Sudah dibalik",
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
          {view === "activity" && (
            <details>
              <summary>Rincian audit</summary>
              <p>Aktor · {r.actor ?? "Pengunjung"}</p>
              <p>ID permintaan · {r.request}</p>
            </details>
          )}
          <RowActions view={view} row={r} today={today} write={writable} />
        </article>
      ))}
      <nav className="cash-nav" aria-label="Halaman hasil">
        {query.page > 1 && <Link href={href(query.page - 1)}>Sebelumnya</Link>}
        <span>Halaman {query.page}</span>
        {hasNext && <Link href={href(query.page + 1)}>Berikutnya</Link>}
      </nav>
    </>
  );
}
