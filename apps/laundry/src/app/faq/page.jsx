import Link from 'next/link';
import { ScrollReveal } from '../components/scroll-reveal.jsx';
import EcosystemFooter from '../components/ecosystem-footer.jsx';
import EcosystemLinks from '../components/ecosystem-links.jsx';
import { faqs } from '../../content/product.mjs';
import { pageMetadata, site } from '../../seo/site.mjs';
import { faqPageSchema } from '../../seo/schema.mjs';
import JsonLd from '../../seo/json-ld.jsx';

export const metadata = pageMetadata('/faq');

export default function FaqPage() {
  return (
    <ScrollReveal className="landing mumix-product-landing mumix-operations-landing">
      <section className="marketing-section" id="faq">
        <div className="section-heading">
          <p className="eyebrow">Bantuan</p>
          <h1>Pertanyaan umum Mumix Laundry</h1>
          <p>Jawaban singkat tentang pesanan, tarif kiloan atau satuan, pembayaran, dan nota digital.</p>
        </div>
        <div className="operations-faq">
          {faqs.map(([question, answer]) => (
            <details key={question}>
              <summary>{question}</summary>
              <p>{answer}</p>
            </details>
          ))}
        </div>
        <p>Ingin melihat pilihan durasi dan harga? <Link href="/paket">Lihat paket langganan Mumix Laundry</Link>.</p>
      </section>
      <JsonLd data={faqPageSchema(faqs, new URL('/faq', site.baseUrl).href)} />
      <EcosystemLinks current="laundry" />
      <EcosystemFooter />
    </ScrollReveal>
  );
}
