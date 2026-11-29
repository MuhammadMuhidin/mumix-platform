import Link from "next/link";
import { publicPlans } from "@/modules/transparency/service";
import { formatMoney } from "@/modules/finance/input";
import { config } from "@/shared/config";
import { sessionDashboard } from "@/shared/page-auth";
import { presentPlans } from "./plan-presentation";

const features = [
  [
    "Kas harian",
    "Catat pemasukan dan pengeluaran. Periksa saldo dan riwayat koreksi dari satu tempat.",
  ],
  [
    "Iuran dan pembayaran",
    "Buat tagihan per periode, lihat tunggakan, dan terima bukti transfer mandiri dari anggota sebelum mencatat pembayaran.",
  ],
  [
    "Portal anggota",
    "Bagikan ringkasan kas melalui tautan. Anda memilih data yang terlihat oleh pengunjung.",
  ],
  [
    "Laporan periode",
    "Pilih bulan atau rentang tanggal, lalu unduh rekap kas dan iuran sebagai PDF atau CSV.",
  ],
];
const faq = [
  [
    "Siapa yang dapat menggunakan MUMIX CASH?",
    "Bendahara yang mengelola satu kas bersama, seperti kas komunitas, perkumpulan, atau organisasi.",
  ],
  [
    "Bagaimana cara mendapatkan akun?",
    "Pilih paket yang tersedia dan hubungi admin melalui WhatsApp. Setelah pembayaran langganan diperiksa, admin mengirim kode sekali pakai untuk menetapkan kata sandi.",
  ],
  [
    "Apakah anggota perlu membuat akun?",
    "Tidak. Anggota dapat membuka portal kas melalui tautan yang dibagikan oleh bendahara tanpa membuat akun.",
  ],
  [
    "Bagaimana cara anggota mengirim bukti pembayaran?",
    "Jika pengiriman diaktifkan oleh bendahara, buka portal kas, masukkan kode anggota yang sudah dimiliki, pilih periode atau tagihan yang dibayar, lalu unggah foto bukti transfer JPEG/PNG (maksimal 5 MiB setelah kompresi). Tidak perlu meminta kode unggah baru. Satu bukti dapat mencakup hingga 50 tagihan anggota yang sama.",
  ],
  [
    "Apakah pembayaran langsung tercatat setelah mengirim bukti?",
    "Tidak. Bendahara memeriksa dana yang diterima terlebih dahulu. Setelah bukti disetujui, tagihan menjadi lunas dan pemasukan tercatat otomatis. Jika ditolak, anggota dapat mengirim ulang bukti untuk tagihan yang masih terbuka.",
  ],
  [
    "Siapa yang bisa melihat laporan dan bukti?",
    "Laporan privat dan bukti pembayaran hanya dapat diakses oleh bendahara. Data yang dipilih untuk portal dapat dilihat oleh siapa saja yang memiliki tautannya.",
  ],
  [
    "Apa yang terjadi saat langganan berakhir?",
    "Portal publik ditutup. Bendahara masih dapat membaca kas dan mengunduh laporan selama akun tetap dapat diakses.",
  ],
];

export default async function Home() {
  const [plans, dashboard] = await Promise.all([publicPlans(), sessionDashboard()]);
  const cards = presentPlans(plans);
  const accountHref = dashboard ?? "/login";
  const wa = config().WHATSAPP_NUMBER;
  return (
    <div className="landing">
      <nav className="landing-nav" aria-label="Beranda">
        <a href="#fitur">Fitur</a>
        <a href="#paket">Paket</a>
        <a href="#faq">FAQ</a>
        <Link className="button secondary" href={accountHref} prefetch={false}>
          {dashboard ? "Dashboard" : "Masuk"}
        </Link>
      </nav>
      <section className="hero">
        <div className="hero-copy">
          <p className="eyebrow">Untuk bendahara kas bersama</p>
          <h1>Catat kas dengan rapi. <em>Bagikan dengan jelas.</em></h1>
          <p className="lead">
            Kelola arus kas, iuran, dan pembayaran dalam satu ruang kerja.
            Bagikan ringkasan yang Anda pilih agar anggota tahu ke mana dana
            bersama digunakan.
          </p>
          <div className="actions">
            <a className="button" href="#paket">
              Lihat paket langganan
            </a>
            <Link className="button secondary" href={accountHref} prefetch={false}>
              {dashboard ? "Dashboard" : "Masuk ke akun"}
            </Link>
          </div>
        </div>
        <div className="hero-visual" aria-hidden="true">
          <div className="hero-sheet">
            <div className="sheet-header">
              <span>Ringkasan kas</span>
            </div>
            <div className="sheet-balance">
              <span>Saldo kas</span>
              <strong>Pemasukan &amp; pengeluaran</strong>
            </div>
            <div className="sheet-bars">
              <i /><i /><i /><i /><i /><i />
            </div>
            <div className="sheet-legend">
              <span>Pemasukan</span><span>Pengeluaran</span>
            </div>
          </div>
          <div className="hero-mark">
            <span>✓</span> Portal anggota
          </div>
        </div>
      </section>

      <section className="landing-section" id="fitur">
        <p className="eyebrow">Fitur inti</p>
        <h2>Dari pencatatan hingga laporan</h2>
        <div className="feature-grid">
          {features.map(([title, copy], index) => (
            <article key={title}>
              <span className="feature-symbol" aria-hidden="true">{["↗", "✓", "◎", "▤"][index]}</span>
              <h3>{title}</h3>
              <p>{copy}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="landing-section" id="paket">
        <p className="eyebrow">Langganan</p>
        <h2>Paket langganan</h2>
        {cards.length ? (
          <>
            <div className="pricing-grid">
              {cards.map((p) => (
                <article
                  className={p.bestValue ? "plan-card plan-card-best" : "plan-card"}
                  key={p.name}
                >
                  <div className="plan-heading">
                    <h3>{p.name}</h3>
                    {p.bestValue && <span className="plan-best">Paling hemat</span>}
                  </div>
                  <p className="plan-price"><strong>{formatMoney(p.price)}</strong></p>
                  <p className="plan-duration">
                    <span>{p.days} hari</span>
                    {p.savings > 0 && <span className="plan-saving">Hemat {p.savings}%</span>}
                  </p>
                  {p.description && (
                    <p className="plan-description">{p.description}</p>
                  )}
                  {wa && (
                    <a
                      className={p.bestValue ? "button" : "button secondary"}
                      href={`https://wa.me/${wa}?text=${encodeURIComponent("Halo, saya ingin memesan paket " + p.name + " untuk MUMIX CASH.")}`}
                    >
                      Pesan melalui WhatsApp
                    </a>
                  )}
                </article>
              ))}
            </div>
            {cards.some((p) => p.savings > 0) && (
              <p className="pricing-note">
                Hemat dibanding harga paket bulanan untuk 3, 6, atau 12 bulan.
              </p>
            )}
          </>
        ) : (
          <p className="empty">Belum ada paket yang tersedia.</p>
        )}
        {plans.length > 0 && !wa && (
          <p className="notice">Pemesanan WhatsApp belum tersedia.</p>
        )}
      </section>

      <section className="landing-section faq" id="faq">
        <p className="eyebrow">Bantuan</p>
        <h2>Pertanyaan umum</h2>
        {faq.map(([question, answer]) => (
          <details key={question}>
            <summary>{question}</summary>
            <p>{answer}</p>
          </details>
        ))}
      </section>
    </div>
  );
}
