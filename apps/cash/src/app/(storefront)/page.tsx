import SubscriptionPlans from '../components/subscription-plans';
import { ScrollReveal } from '../components/scroll-reveal.jsx';
import EcosystemFooter from '../components/ecosystem-footer';
import { publicPlans } from "@/modules/transparency/service";
import { formatMoney } from "@/modules/finance/input";
import { config } from "@/shared/config";
import SubscriptionCard from "../components/subscription-card";
import { presentPlans } from "../plan-presentation";
import { pageMetadata, site } from "../../seo/site.mjs";
import { softwareApplicationSchema } from "../../seo/schema.mjs";
import JsonLd from "../../seo/json-ld.jsx";
import EcosystemLinks from "../components/ecosystem-links.jsx";

export const metadata = pageMetadata("/");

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
const packageDetails = {
  product: "Mumix Kas",
  features: ["Pencatatan kas masuk dan keluar, saldo dan riwayat koreksi", "Tagihan iuran per periode dan pemantauan tunggakan", "Pengiriman bukti transfer mandiri dan verifikasi bendahara", "Portal anggota dengan pengaturan visibilitas", "Laporan periode dan unduhan PDF atau CSV"],
  scope: "Satu kas bersama",
  expiry: "Portal publik ditutup; bendahara masih dapat membaca kas dan mengunduh laporan selama akun dapat diakses.",
};
const faq = [
  [
    "Siapa yang dapat menggunakan MUMIX KAS?",
    "Bendahara yang mengelola satu kas bersama, seperti kas komunitas, perkumpulan, atau organisasi.",
  ],
  [
    "Bagaimana cara mendapatkan akun?",
    "Pilih paket yang tersedia dan hubungi admin melalui WhatsApp. Setelah pembayaran langganan diperiksa, Anda akan menerima tautan sekali pakai melalui email untuk menetapkan kata sandi.",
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
  const plans = await publicPlans();
  const cards = presentPlans(plans);
  const wa = config().WHATSAPP_NUMBER;
  return (
    <ScrollReveal className="landing">
      <section className="hero mumix-landing-hero" id="beranda">
        <div className="hero-copy">
          <p className="eyebrow">Untuk bendahara kas bersama</p>
          <h1>Catat kas dengan rapi. <em>Bagikan dengan jelas.</em></h1>
          <p className="lead">
            Kelola arus kas, iuran, dan pembayaran dalam satu ruang kerja.
            Bagikan ringkasan yang Anda pilih agar anggota tahu ke mana dana
            bersama digunakan.
          </p>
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
        <p className="eyebrow" data-reveal>Fitur inti</p>
        <h2 data-reveal>Dari pencatatan hingga laporan</h2>
        <div className="feature-grid mumix-feature-grid" data-reveal-group>
          {features.map(([title, copy], index) => (
            <article className="mumix-feature-card" key={title}>
              <span className="feature-symbol" aria-hidden="true">{["↗", "✓", "◎", "▤"][index]}</span>
              <h3>{title}</h3>
              <p>{copy}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="landing-section" id="paket" tabIndex={-1}>
        <h2 data-reveal>Paket langganan</h2>
        <p data-reveal>Satu kas bersama, seluruh fitur. Pilih masa langganan sesuai kebutuhan.</p>
        <SubscriptionPlans>
          {cards.map(p => {
            const price = formatMoney(p.price);
            const reference = p.referencePrice !== null ? formatMoney(p.referencePrice) : null;
            const savings = p.savings > 0 ? String(p.savings) : null;
            const href = wa ? `https://wa.me/${wa}?text=${encodeURIComponent([
              "Halo MUMIX, saya ingin memesan paket Mumix Kas.",
              "Paket: " + p.name, "Durasi: " + p.days + " hari", "Harga: " + price,
              ...(reference ? ["Harga pembanding paket bulanan: " + reference, "Hemat: " + savings + "%"] : []),
            ].join("\n"))}` : null;
            return <SubscriptionCard key={p.name} name={p.name} price={price} duration={p.days + " hari"}
              reference={reference} savings={savings} monthly={p.monthlyPriceEquivalent !== null ? formatMoney(p.monthlyPriceEquivalent) : null}
              featured={p.bestValue} description={p.description} href={href} details={packageDetails}/>;
          })}
        </SubscriptionPlans>
        {cards.some(p => p.savings > 0) && <p className="pricing-note">Hemat dibanding harga paket bulanan untuk 3, 6, atau 12 bulan.</p>}
      </section>

      <section className="landing-section faq" id="faq">
        <p className="eyebrow" data-reveal>Bantuan</p>
        <h2 data-reveal>Pertanyaan umum</h2>
        {faq.map(([question, answer]) => (
          <details key={question} data-reveal>
            <summary>{question}</summary>
            <p>{answer}</p>
          </details>
        ))}
      </section>
      <JsonLd data={softwareApplicationSchema({ site, description: site.description, features: features.map(([title]) => title), plans: cards })} />
      <EcosystemLinks current="cash" />
      <EcosystemFooter />
    </ScrollReveal>
  );
}
