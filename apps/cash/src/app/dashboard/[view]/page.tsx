import PaginationControls from "../../components/pagination-controls";
import {QuickTransactions} from "../overview";
import {customerExperience} from "@/modules/finance/customer-experience";
import {snapshotLabel} from "@/modules/report/labels";
import { notFound, redirect } from "next/navigation";
import { cookies } from "next/headers";
import { sessionCookies } from "@/modules/auth/secrets";
import { readSearch, searchCookie } from "@/shared/private-search";
import { FinanceFilter } from "../filter";
import Link from "next/link";
import { protectedPage } from "@/shared/page-auth";
import { formatMoney, listInput, views } from "@/modules/finance/input";
import { listFinance, invoiceYear } from "@/modules/finance/queries";
import { reconcilePayments } from "@/modules/finance/reconciliation";
import { titles } from "../navigation";
import { CashWorkspace } from "../workspace";
import { ActionForm } from "@/app/forms";
import { FinanceAttemptScope } from "@/app/finance-attempt";
import { dashboard } from "@/modules/tenant/service";
import { CreateCommand, RowActions, PayInvoices } from "../commands";
import { InvoiceWorkspace } from "../invoices";

const labels: Record<string, string> = {
  PAYMENT: "Pembayaran iuran",
  PAID: "Lunas",
  BOOKED: "Booking · belum bayar",
  VOID: "Dibatalkan",
  CASH: "Tunai",
  TRANSFER: "Transfer",
  PENDING: "Menunggu verifikasi",
  APPROVED: "Disetujui",
  REJECTED: "Ditolak",
  OPENING: "Saldo awal",
  DIRECT: "Transaksi langsung",
  REVERSAL: "Pembalikan",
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
  "invoices.UPDATE": "Status tagihan diubah",
  PROOF_SUBMITTED: "Bukti diterima",
  BOOKING_CREATED: "Booking dibuat",
  BOOKING_CANCELLED: "Booking dibatalkan",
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
  PORTAL_VISIBILITY: "Visibilitas portal diubah",
  INVOICE_MEMBERSHIP_CORRECTION: "Tagihan di luar masa keanggotaan dibatalkan saat migrasi",
  PORTAL_ENTRY_SHARED: "Transaksi dipilih untuk portal",
  PORTAL_ENTRY_HIDDEN: "Transaksi disembunyikan dari portal",
};
function activityResource(action: string, detail: string) {
  const shortId = detail ? ` · #${detail.slice(0, 8)}` : "";
  if (action.startsWith("payments.")) return `Pembayaran${shortId}`;
  if (action.startsWith("invoices.") || action === "INVOICE_MEMBERSHIP_CORRECTION") return `Tagihan${shortId}`;
  if (action.startsWith("PROOF_")) return `Bukti pembayaran${shortId}`;
  if (action.startsWith("BOOKING_")) return `Booking pembayaran${shortId}`;
  if (action.startsWith("members.")) return `Anggota${shortId}`;
  if (action.startsWith("memberships.")) return `Keanggotaan${shortId}`;
  if (action.startsWith("categories.")) return `Kategori${shortId}`;
  if (action.startsWith("contribution_types.")) return `Jenis iuran${shortId}`;
  if (action.startsWith("contribution_rates.")) return `Tarif iuran${shortId}`;
  if (action.startsWith("ledger_entries.")) return `Arus kas${shortId}`;
  if (action.startsWith("receipts.")) return `Lampiran${shortId}`;
  if (action.startsWith("PORTAL_")) return `Portal transparansi${shortId}`;
  return detail ? `Objek${shortId}` : "Perubahan kas";
}
function activityActor(action: string, actor?: string | null) {
  if (actor) return "Pengelola";
  return action === "INVOICE_MEMBERSHIP_CORRECTION" ? "Sistem" : "Pengunjung";
}
const filters = {
  ledger: ["INCOME", "EXPENSE"],
  members: ["ACTIVE", "INACTIVE", "UPCOMING"],
  categories: ["INCOME", "EXPENSE", "ARCHIVED"],
  contributions: ["MONTHLY", "ONCE"],
  rates: ["MONTHLY", "ONCE"],
  invoices: ["OVERDUE", "UNPAID", "PAID", "VOID"],
  payments: ["CASH", "TRANSFER"],
  proofs: ["PENDING", "APPROVED", "REJECTED"],
  bookings: ["BOOKED","PAID","VOID"],
  activity: [],
};
export default async function FinancePage(
  props: PageProps<"/dashboard/[view]">,
) {
  const { view: slug } = await props.params;
  if (!views.some((v) => v === slug)) notFound();
  const params = await props.searchParams;
  const viewKey = views.find((v) => v === slug)!;
  // Old URLs are not propagated or used for private search.
  if (params.q !== undefined) redirect("/dashboard/" + viewKey);
  const jar = await cookies();
  const q = readSearch(jar.get(searchCookie(viewKey))?.value, jar.get(sessionCookies.customer)?.value, viewKey);
  const validated = listInput.safeParse({ ...params, view: viewKey, q });
  if (!validated.success) notFound();
  const query = validated.data,
    { view } = query;
  const { rows, writable, today, hasNext, retryScope, totals } = await protectedPage("customer", (token) =>
    listFinance(token, query),
  );
  const overview = ["ledger","members"].includes(view) ? await protectedPage("customer", token=>customerExperience(token,false)) : null;
  const publication =
    view === "ledger" && writable
      ? (await protectedPage("customer", dashboard)).profile
      : null;
  const reconciliation =
    view === "payments" ? await protectedPage("customer", reconcilePayments) : null;
  const months =
    view === "invoices"
      ? await protectedPage("customer", (token) => invoiceYear(token, query.period))
      : null;
  function href(page: number) {
    return (
      "/dashboard/" +
      view +
      "?" +
      new URLSearchParams({
        page: String(page),
        sort: query.sort,
        filter: query.filter,
        period: query.period,
        limit: String(query.limit),
      })
    );
  }
  if (view === "invoices") return <FinanceAttemptScope scope={retryScope}><CashWorkspace current={view}><InvoiceWorkspace rows={rows} writable={writable} today={today} totals={totals} months={months ?? []} query={query} hasNext={hasNext}/></CashWorkspace></FinanceAttemptScope>;
  return (
    <FinanceAttemptScope scope={retryScope}>
      <CashWorkspace current={view}>
      <div className="page-heading">
        <h1>{titles[view]}</h1>
        {view === "ledger" && (
          <p>Catat uang masuk dan keluar, lalu periksa riwayat kas. Entri bertanggal masa depan belum masuk saldo hingga tanggal efektif.</p>
        )}
      </div>
      {!writable && (
        <p className="notice">
          Langganan berakhir. Data dapat dibaca dan laporan dapat diunduh.
        </p>
      )}
      {overview&&view==="ledger"&&<><div className="cash-customer-kpis"><div className="notice"><small>Pemasukan bulan ini</small><strong className="cash-positive">{formatMoney(overview.income)}</strong></div><div className="notice"><small>Pengeluaran bulan ini</small><strong className="cash-negative">{formatMoney(overview.expense)}</strong></div></div>{writable&&<QuickTransactions data={overview}/>}</>}
      {overview&&view==="members"&&<div className="cash-customer-kpis"><Link href="/dashboard/members?filter=ACTIVE"><span>Anggota aktif</span><strong>{overview.members}</strong></Link><Link href="/dashboard/members?filter=INACTIVE"><span>Nonaktif</span><strong>{overview.inactive}</strong></Link></div>}
      {writable && <div className="cash-customer-actions"><CreateCommand view={view} today={today} /></div>}
      <section>
        <FinanceFilter key={[view,query.q,query.filter,query.period,query.sort,query.limit].join(":")} view={view} q={query.q} filter={query.filter} sort={query.sort} period={query.period} limit={query.limit}
          options={filters[view].map((s) => ({ value: s, label: labels[s] }))}
          showPeriod={["rates", "ledger", "invoices", "activity", "bookings"].includes(view)} />
      </section>
      {["proofs","bookings","invoices"].includes(view)&&<nav className="cash-customer-subnav" aria-label="Status hasil">{[{value:"",label:"Semua"},...filters[view].map(value=>({value,label:(labels[value]??value)+" ("+(totals.find(t=>t.status===value)?.count??0)+")"}))].map(t=><Link key={t.value} href={"/dashboard/"+view+"?"+new URLSearchParams({filter:t.value,period:query.period,sort:query.sort,limit:String(query.limit)})} aria-current={query.filter===t.value?"page":undefined}>{t.label}</Link>)}</nav>}
      {view==="bookings"&&<p className="notice">Booking belum menjadi pemasukan. Dana diakui setelah pembayaran tercatat.</p>}
      {view === "bookings" && <p><Link href="/dashboard/invoices">Pilih tagihan mendatang untuk booking.</Link> Pembayaran baru dicatat saat dana benar-benar diterima.</p>}
      {view === "bookings" && writable && <PayInvoices today={today} rows={rows.filter(r=>r.status==="BOOKED"&&r.invoiceId).map(r=>({...r,id:r.invoiceId!,status:"UNPAID"}))} />}
      {view==="payments"&&<div className="cash-customer-kpis">{totals.map(t=><div className="notice" key={t.status}><small>{labels[t.status]??t.status} · {t.count} catatan</small><strong>{formatMoney(t.amount)}</strong><small>Nominal catatan, termasuk yang sudah dibalik</small></div>)}</div>}
      {view === "payments" && (
        <Link className="button secondary" href="/dashboard/invoices">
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
      {rows.length === 0 && (
        <div className="cash-customer-empty"><span aria-hidden="true">▤</span><strong>Belum ada data</strong><p>Ubah filter atau tambahkan data untuk memulai.</p></div>
      )}
      <div className={view==="activity"?"cash-customer-timeline":"cash-customer-list"}>{rows.map((r) => (
        <article key={r.id} data-view={view}>
          <div className="row">
            <h2>
              {view === "activity" ? (eventNames[r.label] ?? r.label) : r.label}
            </h2>
            {(r.amount||r.currentRate)&&<strong className={view==="ledger"?(r.status==="INCOME"?"cash-positive":"cash-negative"):""}>{view==="ledger"?(r.status==="INCOME"?"+":"−"):""}{formatMoney((r.amount||r.currentRate)!)}</strong>}
          </div>
          {labels[r.status]&&<span className="cash-customer-status" data-status={r.status}>{labels[r.status]}</span>}
          {view==="members"&&<p>Total tunggakan <strong>{formatMoney(r.arrears??"0")}</strong></p>}
          <p>
            {view === "activity"
              ? activityResource(r.label, r.detail)
              : [
                  labels[r.kind ?? ""],
                  r.detail !== r.status && (labels[r.detail] ?? r.detail),
                  r.day,
                  view === "ledger" && r.day > today && "Terjadwal · belum masuk saldo",
                  r.inactive && (r.inactive > today ? "Dijadwalkan nonaktif pada " : "Nonaktif sejak ") + r.inactive,
                  r.nextJoin && r.nextJoin !== r.day && "Dijadwalkan bergabung pada " + r.nextJoin,
                  r.reversed && "Sudah dibalik",
                  r.bookingId && "Booking · belum bayar",
                ]
                  .filter(Boolean)
                  .join(" · ")}
          </p>
          {view === "activity" && (
            <>
              <small>
                {snapshotLabel(r.day, "Asia/Jakarta")} WIB · {activityActor(r.label, r.actor)}
              </small>
              <details>
                <summary>Rincian audit</summary>
                <p>ID objek · {r.detail || "—"}</p>
                <p>ID aktor · {r.actor ?? (r.label === "INVOICE_MEMBERSHIP_CORRECTION" ? "Sistem" : "Pengunjung")}</p>
                <p>ID permintaan · {r.request}</p>
              </details>
            </>
          )}
          {view==="members"?<div className="cash-member-actions">
            <Link className="button secondary" href={"/dashboard/members/"+r.id}>Lihat detail anggota</Link>
            <RowActions view={view} row={r} today={today} write={writable}/>
          </div>:<RowActions view={view} row={r} today={today} write={writable}/>}
          {publication && publication.status !== "ARCHIVED" && (
            <details>
              <summary>
                {r.publicEntry ? "Dipilih untuk portal" : "Tampilkan di portal"}
              </summary>
              <p>
                Riwayat publik menampilkan tanggal, jenis, dan nominal transaksi
                ini jika opsi riwayat aktif. Isi keterangan publik secara terpisah; jangan sertakan data pribadi.
              </p>
              <ActionForm
                path="/api/customer/portal"
                label={
                  r.publicEntry ? "Sembunyikan transaksi" : "Pilih transaksi"
                }
                fixed={{
                  action: "PUBLIC_ENTRY",
                  entryId: r.id,
                  visible: !r.publicEntry,
                }}
              />
              {r.publicEntry && <ActionForm path="/api/customer/portal" label="Simpan keterangan publik" fixed={{action:"PUBLIC_ENTRY",entryId:r.id,visible:true}} fields={[{name:"description",label:"Keterangan publik (maks. 200 karakter)",value:r.publicDescription ?? "",optional:true,maxLength:200}]} />}
            </details>
          )}
        </article>
      ))}</div>
      {(query.page>1||hasNext)&&<PaginationControls page={query.page} previousHref={query.page>1?href(query.page-1):undefined} nextHref={hasNext?href(query.page+1):undefined}/>}
      </CashWorkspace>
    </FinanceAttemptScope>
  );
}
