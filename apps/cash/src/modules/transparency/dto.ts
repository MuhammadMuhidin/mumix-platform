export const visibilityFields = [
  ["show_balance", "Saldo kas"],
  ["show_movements", "Pemasukan dan pengeluaran"],
  ["show_transactions", "Riwayat transaksi yang dipilih"],
  ["show_contributions", "Total iuran"],
  ["show_payment_status", "Status pembayaran agregat"],
  ["show_reports", "Laporan publik"],
  ["allow_proofs", "Pengiriman bukti pembayaran"],
  ["self_service_proofs", "Pengiriman mandiri tanpa kode unggah (kode anggota dan tagihan dapat dicari)"],
  ["show_member_details", "Nama, status tagihan, tunggakan dan kuitansi anggota dapat dilihat publik"],
] as const;

export type VisibilityKey = (typeof visibilityFields)[number][0];
export type Visibility = Record<Exclude<VisibilityKey, "self_service_proofs" | "show_member_details">, boolean> & Partial<Record<"self_service_proofs" | "show_member_details", boolean>>;

type PublicTransaction = {
  day: string;
  direction: string;
  amount: string;
  kind: string;
  description?: string;
};
type PaymentStatus = {
  paid: string;
  unpaid: string;
  arrears: string;
  paidCount: number;
  unpaidCount: number;
  overdueCount: number;
};
export type PublicData = {
  opening?: string;
  balance?: string;
  income?: string;
  expense?: string;
  transactions?: PublicTransaction[];
  contributions?: { billed: string };
  payments?: PaymentStatus;
};

export type PublicRow = {
  name: string;
  slug: string;
  timezone: string;
  asOf: Date;
  from: string;
  to: string;
  reports: boolean;
  proof: boolean;
  data: { [K in keyof PublicData]: PublicData[K] | null } | null;
};

export type PublicPortal = Pick<PublicRow, "name" | "slug"> & {
  period?: { from: string; to: string; timezone: string; asOf: string };
  reports?: true;
  proof?: true;
  selfService?: true;
  memberDetails?: true;
  data?: PublicData;
};

export function portalDto(row: PublicRow): PublicPortal {
  const { name, slug, reports, proof, data } = row;
  const dto: PublicPortal = { name, slug };
  if (reports || data)
    dto.period = {
      from: row.from,
      to: row.to,
      timezone: row.timezone,
      asOf: row.asOf.toISOString(),
    };
  if (reports) dto.reports = true;
  if (proof) dto.proof = true;
  if (data)
    dto.data = {
      ...(data.balance != null && { balance: data.balance }),
      ...(data.opening != null && { opening: data.opening }),
      ...(data.income != null && { income: data.income }),
      ...(data.expense != null && { expense: data.expense }),
      ...(data.transactions && {
        transactions: data.transactions.map(
          ({ day, direction, amount, kind, description }) => ({
            day,
            direction,
            amount,
            kind,
            ...(description && { description }),
          }),
        ),
      }),
      ...(data.contributions && {
        contributions: { billed: data.contributions.billed },
      }),
      ...(data.payments && {
        payments: {
          paid: data.payments.paid,
          unpaid: data.payments.unpaid,
          arrears: data.payments.arrears,
          paidCount: data.payments.paidCount,
          unpaidCount: data.payments.unpaidCount,
          overdueCount: data.payments.overdueCount,
        },
      }),
    };
  return dto;
}
