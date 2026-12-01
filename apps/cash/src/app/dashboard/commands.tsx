import {CustomerModal,ProofPreview} from "./customer-controls";
import Link from "next/link";
import { ActionForm, type Field } from "@/app/forms";
import { formatMoney, type FinanceView } from "@/modules/finance/input";
import type { ListRow } from "@/modules/finance/queries";
import { Upload } from "./upload";
const code = { name: "code", label: "Kode anggota" },
  name = { name: "name", label: "Nama" },
  amount = { name: "amount", label: "Nominal (rupiah)" };
const note = { name: "note", label: "Keterangan" };
function date(name: string, label: string, value?: string): Field {
  return { name, label, type: "date", value };
}
function Command({
  action,
  label,
  fields,
  id,
  confirmText,
  triggerLabel,
  tone = "secondary",
}: {
  action: string;
  label: string;
  fields: Field[];
  id?: string;
  confirmText?: string;
  triggerLabel?: string;
  tone?: "primary" | "secondary";
}) {
  return (
    <CustomerModal label={triggerLabel ?? label} title={label} tone={tone}>
      <ActionForm
        path="/api/customer/finance"
        label={label}
        fields={fields}
        fixed={id ? { action, id } : { action }}
        confirmText={confirmText}
        successMessage={label+" berhasil."}
        danger={["REVERSE","REVERSE_PAYMENT","REJECT_PROOF","VOID_INVOICE","CANCEL_BOOKING","LEAVE"].includes(action)}
        idempotent
      />
    </CustomerModal>
  );
}
export function CreateCommand({
  view,
  today,
}: {
  view: FinanceView;
  today: string;
}) {
  switch (view) {
    case "members":
      return (
        <Command
          action="MEMBER"
          label="Tambah anggota"
          fields={[code, name, date("joinedOn", "Tanggal bergabung", today)]}
        />
      );
    case "categories":
      return (
        <Command
          action="CATEGORY"
          label="Tambah kategori"
          fields={[
            name,
            {
              name: "direction",
              label: "Arus kas",
              options: [
                { value: "INCOME", label: "Pemasukan" },
                { value: "EXPENSE", label: "Pengeluaran" },
              ],
            },
          ]}
        />
      );
    case "contributions":
      return (
        <Command
          action="CONTRIBUTION"
          label="Tambah jenis iuran"
          fields={[
            name,
            {
              name: "recurrence",
              label: "Jadwal",
              options: [
                { value: "MONTHLY", label: "Bulanan" },
                { value: "ONCE", label: "Sekali bayar" },
              ],
            },
            date("firstDue", "Jatuh tempo pertama", today),
            amount,
          ]}
        />
      );
    case "ledger":
      return (
        <>
          
          <Command
            action="OPENING"
            label="Catat saldo awal"
            fields={[amount, date("date", "Tanggal efektif", today), note]}
          />
        </>
      );
    case "invoices":
      return (
        <Link href="/dashboard/contributions">
          Buat tagihan dari jenis iuran
        </Link>
      );
    default:
      return null;
  }
}
export function RowActions({
  view,
  row: r,
  today,
  write,
}: {
  view: FinanceView;
  row: ListRow;
  today: string;
  write: boolean;
}) {
  if (view === "ledger")
    return (
      <>
        {r.original && <small>Referensi transaksi asal · {r.original}</small>}
        {r.receipt && (
          <p>
            <a href={"/api/customer/receipts?id=" + r.receipt} download>
              Unduh bukti transaksi
            </a>
          </p>
        )}
        {write && !r.receipt && (
          <CustomerModal label="Tambah lampiran"><Upload entryId={r.id}/></CustomerModal>
        )}
        {write &&
          !r.reversed &&
          r.kind !== "REVERSAL" &&
          r.kind !== "PAYMENT" && (
            <Command
              action="REVERSE"
              label="Balikkan transaksi"
              id={r.id}
              confirmText={`Balikkan seluruh transaksi ${r.label} tanggal ${r.day} sebesar ${formatMoney(r.amount!)}? Entri lawan akan ditambahkan ke ledger.`}
              fields={[
                date("date", "Tanggal pembalikan", today),
                { name: "note", label: "Alasan koreksi" },
              ]}
            />
          )}
      </>
    );
  if (view === "proofs")
    return (
      <>
        <CustomerModal label="Lihat bukti pembayaran"><ProofPreview id={r.id}/></CustomerModal>
        <a href={"/api/customer/proofs?id=" + r.id} download>
          Unduh bukti pembayaran
        </a>
        {r.reason && <p>Alasan penolakan · {r.reason}</p>}
        {write && r.status === "PENDING" && (
          <>
            <Command
              action="APPROVE_PROOF"
              id={r.id}
              label="Setujui bukti"
              confirmText={`Dana ${r.label} · ${r.detail} sebesar ${formatMoney(r.amount!)} sudah diterima? Tagihan akan lunas dan pemasukan dicatat.`}
              fields={[date("date", "Tanggal dana diterima", today)]}
            />
            <Command
              action="REJECT_PROOF"
              id={r.id}
              label="Tolak bukti"
              confirmText={`Tolak bukti ${r.label} · ${r.detail} sebesar ${formatMoney(r.amount!)}?`}
              fields={[{ name: "note", label: "Alasan penolakan" }]}
            />
          </>
        )}
      </>
    );
  if (!write) return null;
  if (view === "bookings" && r.status === "BOOKED") return <Command action="CANCEL_BOOKING" id={r.id} label="Batalkan booking" fields={[]} confirmText="Batalkan booking? Tagihan tetap berlaku dan saldo tidak berubah." />;
  if (view === "payments" && !r.reversed)
    return (
      <Command
        action="REVERSE_PAYMENT"
        id={r.id}
        label="Balikkan pembayaran"
      confirmText={`Balikkan ${formatMoney(r.amount!)} milik ${r.label} · ${r.detail}? Tagihan yang masih memenuhi masa keanggotaan akan dibuka kembali.`}
        fields={[
          date("date", "Tanggal pembalikan", today),
          { name: "note", label: "Alasan koreksi" },
        ]}
      />
    );
  if (view === "invoices" && ["UNPAID", "OVERDUE"].includes(r.status))
    return (
      <>
        <Command
          action="VOID_INVOICE"
          id={r.id}
          label="Batalkan tagihan"
          fields={[]}
          confirmText={`Batalkan tagihan ${r.label} · ${r.detail}, jatuh tempo ${r.day}, sebesar ${formatMoney(r.amount!)}? Tagihan akan dikeluarkan dari total iuran dan akses unggahnya ditutup.`}
        />
        {r.day > today && !r.bookingId && <Command action="BOOK" id={r.id} label="Booking pembayaran" fields={[]} confirmText="Booking tagihan periode mendatang. Tidak mencatat uang masuk sampai dana diterima." />}
        {r.bookingId && <Command action="CANCEL_BOOKING" id={r.bookingId} label="Batalkan booking" fields={[]} confirmText="Batalkan booking, tanpa mengubah tagihan atau saldo?" />}
      </>
    );
  if (view === "invoices" && r.status === "VOID" && r.reissueRate && r.reissueAmount)
    return (
      <CustomerModal label="Terbitkan ulang tagihan">
        <ActionForm
          path="/api/customer/finance"
          label="Terbitkan ulang tagihan"
          fixed={{ action: "REISSUE_INVOICE", id: r.id, rateId: r.reissueRate }}
          confirmText={`Terbitkan tagihan pengganti untuk ${r.label} · ${r.detail}, jatuh tempo ${r.day}, sebesar ${formatMoney(r.reissueAmount)}? Tagihan lama tetap tersimpan sebagai riwayat.`}
          idempotent
        />
      </CustomerModal>
    );
  if (view === "members")
    return (
      <>
        <Command
          action="EDIT_MEMBER"
          id={r.id}
          label="Ubah identitas"
          fields={[
            { ...code, value: r.code },
            { ...name, value: r.label },
          ]}
        />
        <Command
          action={r.canRejoin ? "REJOIN" : "LEAVE"}
          id={r.id}
          label={r.canRejoin
            ? (r.scheduledMembership ? "Jadwalkan bergabung kembali" : "Aktifkan kembali")
            : (r.scheduledMembership ? "Jadwalkan nonaktif" : "Nonaktifkan anggota")}
          confirmText={r.canRejoin ? undefined : "Simpan tanggal nonaktif? Tagihan belum lunas yang jatuh tempo di luar masa keanggotaan akan dibatalkan."}
          fields={[
            date(
              "date",
              r.canRejoin
                ? "Tanggal bergabung kembali"
                : "Tanggal pertama nonaktif",
              r.nextMembershipDate,
            ),
          ]}
        />
      </>
    );
  if (view === "categories")
    return (
      <>
        {!r.archived && (
          <CustomerModal label={"Catat "+(r.detail==="INCOME"?"pemasukan":"pengeluaran")} tone={r.detail==="INCOME"?"income":"expense"}>
            <ActionForm
              idempotent
              path="/api/customer/finance"
              label="Simpan transaksi"
              fixed={{ action: "DIRECT", categoryId: r.id }}
              fields={[amount, date("date", "Tanggal efektif", today), note]}
            />
          </CustomerModal>
        )}
        <Command
          action="EDIT_CATEGORY"
          label="Ubah kategori"
          id={r.id}
          fields={[
            { ...name, value: r.label },
            {
              name: "archived",
              label: "Status",
              type: "boolean",
              value: String(r.archived),
              options: [
                { value: "false", label: "Aktif" },
                { value: "true", label: "Diarsipkan" },
              ],
            },
          ]}
        />
      </>
    );
  if (view === "contributions")
    return (
      <>
        <Command
          action="RATE"
          label="Tambah tarif"
          id={r.id}
          fields={[date("validFrom", "Berlaku sejak", today), amount]}
        />
        <Command
          action="GENERATE"
          label="Buat tagihan periode"
          id={r.id}
          fields={[
            {
              name: "period",
              label: "Dari bulan",
              type: "month",
              value: today.slice(0, 7),
            },
            {
              name: "through",
              label: "Sampai bulan (maks. 12 bulan)",
              type: "month",
              value: today.slice(0, 7),
            },
          ]}
        />
      </>
    );
  return null;
}

export function PayInvoices({
  rows,
  today,
  mode = "all",
  memberId,
}: {
  rows: ListRow[];
  today: string;
  mode?: "all" | "bulk" | "member";
  memberId?: string;
}) {
  const groups = new Map<string, ListRow[]>();
  for (const row of rows)
    if (["UNPAID", "OVERDUE"].includes(row.status) && row.memberId) {
      const member = groups.get(row.memberId) ?? [];
      member.push(row);
      groups.set(row.memberId, member);
    }
  const eligible = [...groups.values()].flat();
  return <>
    {mode !== "member" && groups.size > 1 && (
      <Command
        action="BULK_PAY"
        label="Catat pembayaran massal"
        triggerLabel={mode === "bulk" ? "Pembayaran massal" : undefined}
        confirmText="Catat dana yang benar-benar diterima untuk seluruh tagihan terpilih. Jika satu tagihan tidak valid, seluruh batch dibatalkan."
        fields={[
          { name: "invoiceIds", type: "checkboxes", label: "Tagihan dari anggota pada halaman ini", options: eligible.map((i) => ({ value: i.id, label: i.label + " · " + i.code + " · " + i.detail + " · " + i.day + " · " + formatMoney(i.amount!), amount: i.amount })) },
          { name: "method", label: "Metode pembayaran", options: [{ value: "CASH", label: "Tunai" }, { value: "TRANSFER", label: "Transfer" }] },
          date("date", "Tanggal dana diterima", today),
        ]}
      />
    )}
    {mode !== "bulk" && [...groups.entries()].filter(([id]) => mode !== "member" || id === memberId).map(([id, group]) => (
    <Command
      key={id}
      action="PAY"
      label={"Catat pembayaran · " + group[0].label + " · " + group[0].code}
      triggerLabel={mode === "member" ? "Catat pembayaran" : undefined}
      tone={mode === "member" ? "primary" : "secondary"}
      confirmText={
        "Konfirmasi penerimaan dana dari " +
        group[0].label +
        " untuk tagihan berikut."
      }
      fields={[
        {
          name: "invoiceIds",
          type: "checkboxes",
          label: "Tagihan yang dilunasi",
          options: group.map((i) => ({
            value: i.id,
            label: i.detail + " · " + i.day + " · " + formatMoney(i.amount!),
            amount: i.amount,
          })),
        },
        {
          name: "method",
          label: "Metode pembayaran",
          options: [
            { value: "CASH", label: "Tunai" },
            { value: "TRANSFER", label: "Transfer" },
          ],
        },
        date("date", "Tanggal dana diterima", today),
      ]}
    />
  ))}
  </>;
}
