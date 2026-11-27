import { protectedPage } from "@/shared/page-auth";
import { cashSummary } from "@/modules/finance/queries";
import { formatMoney } from "@/modules/finance/input";
import { CashNav } from "./navigation";
export async function CashOverview() {
  const data = await protectedPage(cashSummary);
  return (
    <>
      <CashNav />
      <section>
        <h2>Ringkasan kas</h2>
        <p>
          Per {data.today} · {data.timezone}
        </p>
        <dl className="cash-metrics">
          {[
            ["Saldo kas", data.balance],
            ["Pemasukan bulan ini", data.income],
            ["Pengeluaran bulan ini", data.expense],
            ["Tunggakan", data.arrears],
          ].map(([key, value]) => (
            <div key={key}>
              <dt>{key}</dt>
              <dd>{formatMoney(value)}</dd>
            </div>
          ))}
        </dl>
        {BigInt(data.balance) < 0 && (
          <p role="status">Kas mengalami defisit.</p>
        )}
      </section>
    </>
  );
}
