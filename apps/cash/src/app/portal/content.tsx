import Link from "next/link";
import { formatMoney } from "@/modules/finance/input";
import { dateLabel, reportLabels } from "@/modules/report/labels";
import type { PublicPortal } from "@/modules/transparency/dto";

export function PortalContent({
  portal,
  preview = false,
}: {
  portal: PublicPortal;
  preview?: boolean;
}) {
  const { name, slug, data, period } = portal;
  const amounts: [string, string | undefined][] = [
    ["Saldo kas", data?.balance],
    ["Pemasukan", data?.income],
    ["Pengeluaran", data?.expense],
  ];
  const payments = data?.payments;
  const transactions = data?.transactions;
  return (
    <>
      <div className="portal-title">
        <p className="eyebrow">Portal transparansi</p>
        {preview ? <h3>{name}</h3> : <h1>{name}</h1>}
        {period && (
          <p>
            {dateLabel(period.from)} – {dateLabel(period.to)} ·{" "}
            {period.timezone}
          </p>
        )}
      </div>
      {amounts.some(([, value]) => value != null) && (
        <dl className="cash-metrics portal-metrics">
          {amounts.map(
            ([label, value]) =>
              value != null && (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{formatMoney(value)}</dd>
                </div>
              ),
          )}
        </dl>
      )}
      {(data?.contributions || payments) && (
        <section aria-label="Ringkasan iuran">
          {preview ? <h3>Ringkasan iuran</h3> : <h2>Ringkasan iuran</h2>}
          <dl className="cash-metrics">
            {data?.contributions && (
              <div>
                <dt>Total iuran</dt>
                <dd>{formatMoney(data.contributions.billed)}</dd>
              </div>
            )}
            {payments && (
              <>
                <div>
                  <dt>Lunas · {payments.paidCount} tagihan</dt>
                  <dd>{formatMoney(payments.paid)}</dd>
                </div>
                <div>
                  <dt>Belum jatuh tempo · {payments.unpaidCount} tagihan</dt>
                  <dd>
                    {formatMoney(
                      (
                        BigInt(payments.unpaid) - BigInt(payments.arrears)
                      ).toString(),
                    )}
                  </dd>
                </div>
                <div>
                  <dt>Menunggak · {payments.overdueCount} tagihan</dt>
                  <dd>{formatMoney(payments.arrears)}</dd>
                </div>
              </>
            )}
          </dl>
        </section>
      )}
      {transactions && (
        <section aria-label="Transaksi publik">
          {preview ? <h3>Transaksi publik</h3> : <h2>Transaksi publik</h2>}
          {transactions.length ? (
            <ul className="transaction-list">
              {transactions.map((entry, index) => (
                <li key={index} className="row">
                  <span>
                    <strong>{reportLabels[entry.direction]}</strong>
                    <small>
                      {reportLabels[entry.kind]} · {dateLabel(entry.day)}
                    </small>
                  </span>
                  <strong>{formatMoney(entry.amount)}</strong>
                </li>
              ))}
            </ul>
          ) : (
            <p className="empty">
              Belum ada transaksi yang dibagikan pada periode ini.
            </p>
          )}
          {transactions.length === 100 && (
            <p className="muted">Menampilkan 100 transaksi terbaru.</p>
          )}
        </section>
      )}
      {(portal.reports || portal.proof) && (
        <div className="actions portal-actions">
          {portal.reports &&
            (preview ? (
              <span>Lihat laporan publik</span>
            ) : (
              <Link
                className="button secondary"
                prefetch={false}
                href={`/member/${slug}/laporan`}
              >
                Lihat laporan publik
              </Link>
            ))}
          {portal.proof &&
            (preview ? (
              <span>Kirim bukti pembayaran</span>
            ) : (
              <Link
                className="button"
                prefetch={false}
                href={`/member/${slug}/bukti`}
              >
                Kirim bukti pembayaran
              </Link>
            ))}
        </div>
      )}
    </>
  );
}
