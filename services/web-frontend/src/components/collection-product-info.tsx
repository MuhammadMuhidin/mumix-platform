import type { RefObject } from 'react';
import { collectionFeatures, collectionSpecifications } from '@/lib/collection-product';

function Check() {
  return <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m8 12 2.5 2.5 5.5-5.5"/></svg>;
}

function ProductSpecifications() {
  return <dl className="mumix-product-specs">
    {collectionSpecifications.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
  </dl>;
}

export function ThemeProductDetails({ onOpen }: { onOpen: (trigger: HTMLButtonElement) => void }) {
  return <>
    <div className="mumix-card-included"><Check/><span>Seluruh fitur undangan tersedia</span></div>
    <button type="button" className="quiet mumix-card-inclusions" aria-haspopup="dialog" aria-controls="collection-product-dialog"
      onClick={event => onOpen(event.currentTarget)}>
      <span>Lihat detail yang didapat</span>
      <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="m9 18 6-6-6-6"/></svg>
    </button>
  </>;
}

export function CollectionProductDialog({ dialogRef, themeName, onClose }: {
  dialogRef: RefObject<HTMLDialogElement | null>;
  themeName: string;
  onClose: () => void;
}) {
  return <dialog ref={dialogRef} id="collection-product-dialog" className="mumix-product-modal"
    aria-labelledby="collection-product-dialog-title" onClose={onClose}
    onClick={event => { if (event.target === event.currentTarget) dialogRef.current?.close(); }}>
    <div className="mumix-product-modal-panel">
      <header className="mumix-product-modal-header">
        <div><span className="mumix-product-modal-theme">{themeName}</span><h2 id="collection-product-dialog-title">Detail yang didapat</h2></div>
        <button type="button" className="quiet mumix-product-modal-close" aria-label="Tutup detail" autoFocus onClick={() => dialogRef.current?.close()}>
          <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="m6 6 12 12M18 6 6 18"/></svg>
        </button>
      </header>
      <div className="mumix-product-modal-content">
        <h3>Fitur undangan</h3>
        <ul className="mumix-product-features">
          {collectionFeatures.map(feature => <li key={feature}><Check/><span>{feature}</span></li>)}
        </ul>
        <p className="mumix-product-note">Semua tema mendukung fitur yang sama. Bagian opsional tampil sesuai data yang diisi.</p>
        <h3>Spesifikasi produk</h3>
        <ProductSpecifications />
      </div>
      <div className="mumix-product-modal-actions"><button type="button" onClick={() => dialogRef.current?.close()}>Tutup</button></div>
    </div>
  </dialog>;
}

export function CollectionProductInformation() {
  return <section className="mumix-product-info" id="spesifikasi-undangan" aria-labelledby="collection-specs-title">
    <h2 id="collection-specs-title">Spesifikasi produk</h2>
    <p>Ketahui kapasitas dan ketentuan sebelum memesan.</p>
    <ProductSpecifications />
  </section>;
}
