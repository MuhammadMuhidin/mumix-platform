import { formatMoney } from "@/modules/finance/input";
import type { ReportDocument } from "@/modules/report/document";
import { dateLabel, snapshotLabel } from "@/modules/report/labels";

export function ReportFilters({
  action,
  from,
  to,
}: {
  action: string;
  from: string;
  to: string;
}) {
  return (
    <div className="grid report-filters">
      <form method="get" action={action} className="cash-filter">
        <label>
          Bulan
          <input
            name="month"
            type="month"
            required
            defaultValue={from.slice(0, 7)}
          />
        </label>
        <button>Lihat bulan</button>
      </form>
      <form method="get" action={action} className="cash-filter">
        <label>
          Dari tanggal
          <input name="from" type="date" required defaultValue={from} />
        </label>
        <label>
          Sampai tanggal
          <input name="to" type="date" required defaultValue={to} />
        </label>
        <button>Terapkan periode</button>
      </form>
    </div>
  );
}

export function ReportView({
  report,
  exportPath,
}: {
  report: ReportDocument;
  exportPath: string;
}) {
  const { sections, from, to, timezone, asOf } = report;
  const exportUrl = (format: string) =>
    exportPath + "?" + new URLSearchParams({ from, to, format });
  return (
    <>
      <div className="row report-export">
        <p>
          <strong>
            {dateLabel(from)} – {dateLabel(to)}
          </strong>
          <br />
          <small>
            Diambil {snapshotLabel(asOf, timezone)} · {timezone}
          </small>
        </p>
        <div className="actions">
          <a className="button secondary" href={exportUrl("pdf")} download>
            Unduh PDF
          </a>
          <a className="button secondary" href={exportUrl("csv")} download>
            Unduh CSV
          </a>
        </div>
      </div>
      {sections.length === 0 && (
        <p className="empty">
          Belum ada data yang dibagikan untuk periode ini.
        </p>
      )}
      {sections.map((section, index) => (
        <section key={section.heading} aria-labelledby={"report-" + index}>
          <h2 id={"report-" + index}>{section.heading}</h2>
          {section.rows.length === 0 ? (
            <p className="empty">Belum ada data pada periode ini.</p>
          ) : (
            <>
              <div
                className="table-wrap"
                tabIndex={0}
                role="region"
                aria-labelledby={"report-" + index}
              >
                <table>
                  <thead>
                    <tr>
                      {section.columns.map((column) => (
                        <th key={column} scope="col">
                          {column}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {section.rows.slice(0, 25).map((row, i) => (
                      <tr key={i}>
                        {row.map((cell, k) => (
                          <td key={k}>
                            {typeof cell === "string"
                              ? cell
                              : formatMoney(cell.rupiah)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {section.rows.length > 25 && (
                <p className="muted">
                  Menampilkan 25 dari {section.rows.length} baris. Unduhan
                  memuat seluruh hasil.
                </p>
              )}
            </>
          )}
        </section>
      ))}
    </>
  );
}
