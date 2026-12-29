import Link from 'next/link';
import { ScrollReveal } from '../components/scroll-reveal.jsx';
import EcosystemFooter from '../components/ecosystem-footer';
import { faqs } from '../../content/product.mjs';
import { pageMetadata, site } from '../../seo/site.mjs';
import { faqPageSchema } from '../../seo/schema.mjs';
import JsonLd from '../../seo/json-ld.jsx';
import EcosystemLinks from '../components/ecosystem-links.jsx';

export const metadata = pageMetadata('/faq');

export default function FaqPage() {
  return (
    <ScrollReveal className="mumix-product-landing booking-landing">
      <section id="faq">
        <div className="booking-heading">
          <p className="mumix-product-kicker">Bantuan</p>
          <h1>Pertanyaan umum Mumix Reservasi</h1>
          <p>Jawaban tentang akun pelanggan, pembayaran, layanan, check-in, dan langganan.</p>
        </div>
        <div className="booking-faq">
          {faqs.map(([question, answer]) => (
            <details key={question}>
              <summary>{question}</summary>
              <p>{answer}</p>
            </details>
          ))}
        </div>
        <p>Ingin melihat pilihan durasi dan harga? <Link href="/paket">Lihat paket langganan Mumix Reservasi</Link>.</p>
      </section>
      <JsonLd data={faqPageSchema(faqs, new URL('/faq', site.baseUrl).href)} />
      <EcosystemLinks current="booking" />
      <EcosystemFooter />
    </ScrollReveal>
  );
}
