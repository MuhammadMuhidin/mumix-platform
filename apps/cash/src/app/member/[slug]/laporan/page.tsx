import Link from "next/link";
import { notFound } from "next/navigation";
import { currentReport, memberPortal } from "@/app/portal/server";
import { ReportFilters, ReportView } from "@/app/report-view";
import { publicDocument } from "@/modules/report/document";
import { reportQuery, resolvePeriod } from "@/modules/report/period";
import { Fault } from "@/shared/errors";

export const metadata = { robots: { index: false, follow: false } };
export default async function PublicReport({
  params,
  searchParams,
}: PageProps<"/member/[slug]/laporan">) {
  const { slug } = await params;
  const active = await currentReport(slug);
  if (!active.period) notFound();
  const query = reportQuery(await searchParams);
  const href = `/member/${slug}/laporan`;
  let portal = active;
  let error = "";
  if (!query.success)
    error = "Pilih satu bulan atau isi kedua tanggal periode.";
  else if (query.data.month || query.data.from) {
    try {
      const range = resolvePeriod(query.data, active.period.to);
      portal = await memberPortal(slug, range);
    } catch (e) {
      if (!(e instanceof Fault && e.status === 400)) throw e;
      error = e.message;
    }
  }
  if (!portal.period) notFound();
  return (
    <div className="portal">
      <Link href={`/member/${slug}`} prefetch={false}>
        Kembali ke portal
      </Link>
      <div className="page-heading">
        <p className="eyebrow">{portal.name}</p>
        <h1>Laporan publik</h1>
      </div>
      {error && (
        <p role="alert" className="notice">
          {error}
        </p>
      )}
      <section aria-label="Filter laporan">
        <ReportFilters
          action={href}
          from={portal.period.from}
          to={portal.period.to}
        />
      </section>
      {!error && (
        <ReportView
          report={publicDocument({ ...portal, period: portal.period })}
          exportPath={`/api/public/${slug}/export`}
        />
      )}
    </div>
  );
}
