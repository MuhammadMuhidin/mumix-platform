import Link from 'next/link';
import { ScrollReveal } from "../../components/scroll-reveal.jsx";
import EcosystemFooter from "../../components/ecosystem-footer";
import { pageMetadata, site } from "../../../seo/site.mjs";
import { faqPageSchema } from "../../../seo/schema.mjs";
import JsonLd from "../../../seo/json-ld.jsx";
import EcosystemLinks from "../../components/ecosystem-links.jsx";

export const metadata = pageMetadata("/faq");

const faqs = [
  ["Apakah pengunjung perlu login?", "Tidak. Pengunjung cukup memindai QR meja dan menunjukkan nomor pesanan kepada kasir."],
  ["Bagaimana pembayaran dilakukan?", "Kasir memeriksa pesanan dan mengonfirmasi pembayaran secara manual. Tidak ada payment gateway atau biaya transaksi dari Mumix Resto."],
  ["Apakah mendukung printer thermal?", "Struk dan tiket dapur dapat dicetak melalui dialog browser dengan format 58 mm atau 80 mm sesuai dukungan perangkat dan printer."],
  ["Bagaimana jika langganan berakhir?", "Operasional berhenti. Pemilik tetap bisa membaca dan mengekspor riwayat."],
];

export default function FaqPage() {
  return (
    <ScrollReveal className="mumix-product-landing order-landing">
      <section className="marketing-section">
        <div className="section-heading">
          <p className="eyebrow">Bantuan</p>
          <h1>Pertanyaan umum Mumix Resto</h1>
          <p>Jawaban tentang QR meja, pemesanan, pembayaran, struk, dan masa aktif langganan.</p>
        </div>
        <div className="faq-list">
          {faqs.map(([question, answer]) => <details key={question}><summary>{question}</summary><p>{answer}</p></details>)}
        </div>
        <p>Ingin melihat pilihan durasi dan harga? <Link href="/paket">Lihat paket langganan Mumix Resto</Link>.</p>
      </section>
      <JsonLd data={faqPageSchema(faqs, new URL("/faq", site.baseUrl).href)} />
      <EcosystemLinks current="order" />
      <EcosystemFooter />
    </ScrollReveal>
  );
}
