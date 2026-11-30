import { protectedPage } from "@/shared/page-auth";
import { privateReport } from "@/modules/report/service";
import { privateDocument } from "@/modules/report/document";
import { reportQuery } from "@/modules/report/period";
import { Fault } from "@/shared/errors";
import { CashWorkspace } from "../workspace";
import { ReportFilters, ReportView } from "@/app/report-view";

const action = "/dashboard/reports";
export default async function Reports({
  searchParams,
}: PageProps<"/dashboard/reports">) {
  const parsed = reportQuery(await searchParams);
  const { report, error } = await protectedPage(async (token) => {
    try {
      if (!parsed.success)
        throw new Fault(
          400,
          "Pilih satu bulan atau isi kedua tanggal periode.",
        );
      return {
        report: privateDocument(await privateReport(token, parsed.data)),
        error: "",
      };
    } catch (e) {
      if (e instanceof Fault && (e.status === 400 || e.status === 422))
        return { report: null, error: e.message };
      throw e;
    }
  });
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
        <ReportFilters
          action={action}
          from={report?.from ?? ""}
          to={report?.to ?? ""}
        />
      </section>
      {report && (
        <ReportView report={report} exportPath="/api/customer/export" />
      )}
    </CashWorkspace>
  );
}
