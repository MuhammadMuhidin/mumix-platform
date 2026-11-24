import Link from 'next/link';
import { collectionFeatures, collectionSpecifications, collectionFaq } from '@/lib/collection-product';

function Check() {
  return <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m8 12 2.5 2.5 5.5-5.5"/></svg>;
}

export function CollectionBenefits() {
  return <section className="mumix-product-info mumix-product-benefits" aria-labelledby="collection-benefits-title">
    <h2 id="collection-benefits-title">Semua tema, fitur lengkap</h2>
    <p>Pilih desain yang kamu sukai. Semua tema mendukung fitur undangan digital yang sama.</p>
    <ul className="mumix-product-features">
      {collectionFeatures.map(feature => <li key={feature}><Check/><span>{feature}</span></li>)}
    </ul>
    <p className="mumix-product-note">Bagian opsional ditampilkan sesuai data yang kamu isi.</p>
    <a className="mumix-product-jump" href="#spesifikasi-undangan">Lihat spesifikasi lengkap ↓</a>
  </section>;
}

export function ThemeProductDetails() {
  return <>
    <div className="mumix-card-included"><Check/><span>Seluruh fitur undangan tersedia</span></div>
    <details className="mumix-product-disclosure mumix-card-inclusions">
      <summary>Lihat detail yang didapat</summary>
      <ul>{collectionFeatures.map(feature => <li key={feature}>{feature}</li>)}</ul>
      <a href="#spesifikasi-undangan">Spesifikasi lengkap ↓</a>
    </details>
  </>;
}

export function CollectionProductInformation() {
  return <>
    <section className="mumix-product-info" id="spesifikasi-undangan" aria-labelledby="collection-specs-title">
      <h2 id="collection-specs-title">Spesifikasi produk</h2>
      <p>Ketahui kapasitas dan ketentuan sebelum memesan.</p>
      <dl className="mumix-product-specs">
        {collectionSpecifications.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
      </dl>
    </section>
    <section className="mumix-product-info" aria-labelledby="collection-faq-title">
      <h2 id="collection-faq-title">Pertanyaan yang sering diajukan</h2>
      <div className="mumix-product-faq">
        {collectionFaq.map(([question, answer]) => <details className="mumix-product-disclosure" key={question}><summary>{question}</summary><p>{answer}</p></details>)}
      </div>
    </section>
    <footer className="mumix-product-footer">
      <strong>Mumix Store</strong>
      <span>Undangan pernikahan digital</span>
      <Link href="/">Kembali ke beranda</Link>
    </footer>
  </>;
}
