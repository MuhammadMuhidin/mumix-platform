import Link from 'next/link';
import type { loadResponseCounts, loadResponses } from '@/lib/customer';
import { HistoryTimestamp } from './history-timestamp';

type Counts = Awaited<ReturnType<typeof loadResponseCounts>>;
type Responses = Awaited<ReturnType<typeof loadResponses>>;
type Tab = 'rsvp' | 'ucapan';

export function ArchivedOrderHistory({
  orderId, themeName, couple, publishedAt, expiredAt, counts, responses,
  tab, rsvpPage, wishPage, page, totalPages,
}: {
  orderId: string;
  themeName: string;
  couple: string;
  publishedAt: string | null;
  expiredAt: string | null;
  counts: Counts;
  responses: Responses | null;
  tab: Tab;
  rsvpPage: number;
  wishPage: number;
  page: number;
  totalPages: number;
}) {
  const detailHref = (nextTab: Tab, nextPage: number) => {
    const params = new URLSearchParams({
      tab: nextTab,
      halamanRsvp: String(nextTab === 'rsvp' ? nextPage : rsvpPage),
      halamanUcapan: String(nextTab === 'ucapan' ? nextPage : wishPage),
    });
    return '/dashboard/' + orderId + '?' + params.toString() + '#detail-riwayat';
  };

  return (
    <>
      <section className="panel mumix-history-overview" aria-labelledby="ringkasan-riwayat" data-reveal>
        <span className="mumix-section-eyebrow">Arsip pernikahan</span>
        <h2 id="ringkasan-riwayat">Ringkasan Undangan</h2>
        <p>Undangan sudah kedaluwarsa. Informasi berikut hanya dapat dilihat.</p>
        <dl className="mumix-history-meta">
          <div><dt>Nama mempelai</dt><dd>{couple}</dd></div>
          <div><dt>Tema undangan</dt><dd>{themeName}</dd></div>
          <div><dt>Mulai tayang</dt><dd><HistoryTimestamp value={publishedAt} /></dd></div>
          <div><dt>Kedaluwarsa</dt><dd><HistoryTimestamp value={expiredAt} /></dd></div>
        </dl>
      </section>

      <div className="mumix-history-metrics" data-reveal>
        <section className="panel mumix-history-metric" aria-labelledby="riwayat-total-rsvp">
          <h2 id="riwayat-total-rsvp">RSVP Tamu</h2>
          <p className="mumix-history-total">{counts.rsvps}</p>
          <p className="mumix-history-metric-description">Respons RSVP diterima, bukan jumlah orang hadir.</p>
        </section>
        <section className="panel mumix-history-metric" aria-labelledby="riwayat-total-ucapan">
          <h2 id="riwayat-total-ucapan">Ucapan Tamu</h2>
          <p className="mumix-history-total">{counts.wishes}</p>
          <p className="mumix-history-metric-description">Ucapan yang dikirim ke undangan.</p>
        </section>
      </div>

      <section className="panel mumix-history-export" aria-labelledby="history-export-title" data-reveal>
        <h2 id="history-export-title">Simpan arsip pernikahan</h2>
        <p>Unduh seluruh data kehadiran dan ucapan tamu dalam satu file Excel sebagai kenang-kenangan.</p>
        {counts.rsvps + counts.wishes > 0 ? (
          <a className="button" href={'/api/orders/' + orderId + '/responses/export'} download>
            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5" /></svg>
            Unduh Excel
          </a>
        ) : <button type="button" disabled>Unduh Excel</button>}
        {counts.rsvps + counts.wishes === 0 && <p>Belum ada respons tamu untuk diunduh.</p>}
      </section>

      <section id="detail-riwayat" className="panel mumix-history-details" aria-labelledby="riwayat-detail-heading" data-reveal>
        <h2 id="riwayat-detail-heading">Detail Respons Tamu</h2>
        <nav className="mumix-history-tabs" aria-label="Jenis detail riwayat">
          <Link href={detailHref('rsvp', rsvpPage)} aria-current={tab === 'rsvp' ? 'page' : undefined}>
            RSVP Tamu ({counts.rsvps})
          </Link>
          <Link href={detailHref('ucapan', wishPage)} aria-current={tab === 'ucapan' ? 'page' : undefined}>
            Ucapan Tamu ({counts.wishes})
          </Link>
        </nav>
        {tab === 'rsvp' ? (
          <div aria-label="Detail RSVP Tamu">
            {responses?.rsvps.length ? (
              <ul className="records mumix-history-responses">
                {responses.rsvps.map(({ id, name, attendance, guestCount }) => (
                  <li key={id}>
                    <strong>{name}</strong>
                    <span>{attendance === 'HADIR' ? 'Hadir · ' + guestCount + ' tamu' : 'Tidak hadir'}</span>
                  </li>
                ))}
              </ul>
            ) : <p>Belum ada respons RSVP.</p>}
          </div>
        ) : (
          <div aria-label="Detail Ucapan Tamu">
            {responses?.wishes.length ? (
              <ul className="records mumix-history-responses">
                {responses.wishes.map(({ id, name, message }) => (
                  <li key={id}><strong>{name}</strong><p>{message}</p></li>
                ))}
              </ul>
            ) : <p>Belum ada ucapan tamu.</p>}
          </div>
        )}
        {totalPages > 1 && (
          <nav className="mumix-history-pagination" aria-label={'Halaman detail ' + (tab === 'rsvp' ? 'RSVP' : 'ucapan')}>
            {page > 0 ? <Link href={detailHref(tab, page - 1)}>← Sebelumnya</Link> : <span />}
            <span>Halaman {page + 1} dari {totalPages}</span>
            {page + 1 < totalPages ? <Link href={detailHref(tab, page + 1)}>Berikutnya →</Link> : <span />}
          </nav>
        )}
      </section>
    </>
  );
}
