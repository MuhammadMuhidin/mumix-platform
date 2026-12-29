import { ScrollReveal } from "../../components/scroll-reveal.jsx";
import EcosystemFooter from "../../components/ecosystem-footer";
import { faqs } from "../../../content/product.mjs";
import { pageMetadata, site } from "../../../seo/site.mjs";
import { faqPageSchema } from "../../../seo/schema.mjs";
import JsonLd from "../../../seo/json-ld.jsx";
import EcosystemLinks from "../../components/ecosystem-links.jsx";

export const metadata = pageMetadata("/faq");

export default function FaqPage() {
  return (
    <ScrollReveal className="landing">
      <section className="landing-section faq" id="faq">
        <p className="eyebrow">Bantuan</p>
        <h1>Pertanyaan umum Mumix Kas</h1>
        <p>Jawaban tentang akses bendahara, portal anggota, bukti pembayaran, laporan, dan langganan.</p>
        {faqs.map(([question, answer]) => (
          <details key={question}>
            <summary>{question}</summary>
            <p>{answer}</p>
          </details>
        ))}
        <p>Ingin melihat pilihan durasi dan harga? <a href="/paket">Lihat paket langganan Mumix Kas</a>.</p>
      </section>
      <JsonLd data={faqPageSchema(faqs, new URL("/faq", site.baseUrl).href)} />
      <EcosystemLinks current="cash" />
      <EcosystemFooter />
    </ScrollReveal>
  );
}
