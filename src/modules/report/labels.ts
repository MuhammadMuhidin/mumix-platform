export const reportLabels: Record<string, string> = {
  INCOME: "Pemasukan",
  EXPENSE: "Pengeluaran",
  OPENING: "Saldo awal",
  DIRECT: "Transaksi langsung",
  PAYMENT: "Pembayaran iuran",
  REVERSAL: "Pembalikan",
  OVERDUE: "Menunggak",
  PAID: "Lunas",
  VOID: "Dibatalkan",
  UNPAID: "Belum jatuh tempo",
  CASH: "Tunai",
  TRANSFER: "Transfer",
};

export function dateLabel(day: string) {
  return new Intl.DateTimeFormat("id-ID", {
    dateStyle: "medium",
    timeZone: "UTC",
  }).format(new Date(day + "T00:00:00Z"));
}

export function snapshotLabel(asOf: string | Date, timezone: string) {
  return new Intl.DateTimeFormat("id-ID", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: timezone,
  }).format(new Date(asOf));
}
