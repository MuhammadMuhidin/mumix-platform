import { protectedPage } from "@/shared/page-auth";
import { privateReport } from "@/modules/report/service";
import { privateDocument } from "@/modules/report/document";
import { reportQuery } from "@/modules/report/period";
import { Fault } from "@/shared/errors";
import { CashWorkspace } from "../workspace";
import { ReportView } from "@/app/report-view";

import Link from "next/link";
import {formatMoney} from "@/modules/finance/input";
import {CustomerModal} from "../customer-controls";
import {localDate} from "@/modules/finance/queries";
import {monthEnd} from "@/modules/report/period";
const action = "/dashboard/reports";
export default async function Reports({
  searchParams,
}: PageProps<"/dashboard/reports">) {
  const params=await searchParams;
  const parsed = reportQuery(params);
  const preset=(["today","this-month","last-month"] as const).find(p=>p===params.preset);
  const selected=preset??(params.from||params.to||params.month?"custom":"this-month");
  const { report, totals, error } = await protectedPage("customer", async (token) => {
    try {
      if (!parsed.success)
        throw new Fault(
          400,
          "Pilih satu bulan atau isi kedua tanggal periode.",
        );
      const data=await privateReport(token,parsed.data,preset);
      return {
        report: privateDocument(data),totals:data.totals,
        error: "",
      };
    } catch (e) {
      if (e instanceof Fault && (e.status === 400 || e.status === 422))
        return { report: null, totals:null, error: e.message };
      throw e;
    }
  });
  const today=report?localDate(new Date(report.asOf),report.timezone):"";
  const displayedEnd=selected==="this-month"&&today?monthEnd(today.slice(0,7)):report?.to;
  const realization=totals&&BigInt(totals.billed)>0n?Number(BigInt(totals.paid)*10000n/BigInt(totals.billed))/100:0;
  return (
    <CashWorkspace current="reports">
      <div className="page-heading">
        <h1>Laporan</h1>
        <p>Rekap kas dan iuran per bulan atau rentang tanggal.</p>
      </div>
      {error && (
        <p role="alert" className="notice">
          {error} <a href={action}>Kembali ke bulan ini</a>
        </p>
      )}
      <section aria-label="Filter laporan">
        <nav className="cash-customer-period" aria-label="Periode laporan">{[{id:"today",label:"Hari ini"},{id:"this-month",label:"Bulan ini"},{id:"last-month",label:"Bulan lalu"}].map(p=><Link key={p.id} href={action+"?preset="+p.id} aria-current={selected===p.id?"page":undefined}>{p.label}</Link>)}<CustomerModal label="Kustom" tone={selected==="custom"?"primary":"secondary"}><form method="get" action={action}><label>Dari tanggal<input name="from" type="date" defaultValue={report?.from??""} required/></label><label>Sampai tanggal<input name="to" type="date" defaultValue={displayedEnd??""} required/></label><button>Terapkan periode</button></form></CustomerModal></nav>{report&&<p>Periode pilihan: {report.from} – {displayedEnd}. Data efektif hingga {report.to}.</p>}
      </section>
      {totals&&<><div className="cash-customer-balance"><p>Saldo akhir periode</p><strong>{formatMoney(totals.closing)}</strong></div><section><h2>Arus kas periode</h2><dl className="cash-customer-account-data">{[["Saldo awal",totals.opening],["Pemasukan",totals.income],["Pengeluaran",totals.expense],["Surplus/defisit",(BigInt(totals.income)-BigInt(totals.expense)).toString()]].map(([label,value])=><div key={label}><dt>{label}</dt><dd>{formatMoney(value)}</dd></div>)}</dl></section><section><h2>Realisasi iuran</h2><p>{formatMoney(totals.paid)} dari {formatMoney(totals.billed)} · {realization.toLocaleString("id-ID")}%</p><progress max={100} value={Math.max(0,Math.min(100,realization))} aria-label="Realisasi iuran"/></section></>}
      {report && (
        <ReportView report={report} exportPath="/api/customer/export" />
      )}
    </CashWorkspace>
  );
}
