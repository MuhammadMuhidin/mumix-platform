'use client';

import Link from 'next/link';
import { useCart } from '@/lib/cart-store';
import { ThemePreview } from './theme-preview';

export function Cart({ contact }: { contact?: string }) {
  const { selection, remove } = useCart();
  const message = ['Halo, saya ingin memesan tema undangan berikut.', '', ...selection.map(({ name }) => `- ${name}`)].join('\n');

  if (selection.length === 0) {
    return (
      <section className="mumix-cart-empty">
        <h2>Keranjang kosong</h2>
        <p>Pilih tema undangan untuk memulai pesananmu.</p>
        <Link className="button" href="/collections">Lihat koleksi</Link>
      </section>
    );
  }

  return (
    <>
      <p className="mumix-cart-count" role="status">{selection.length} tema di keranjang.</p>
      <div className="mumix-cart-grid">
        <ul className="mumix-cart-items">
          {selection.map(({ id, name }) => (
            <li key={id}>
              <ThemePreview id={id} />
              <div>
                <h2>{name}</h2>
                <p>Undangan website</p>
                <div className="actions">
                  <Link href={`/demo/${id}`}>Lihat demo <span className="mumix-sr-only">{name}</span></Link>
                  <button type="button" className="quiet" onClick={() => remove(id)}>Hapus {name}</button>
                </div>
              </div>
            </li>
          ))}
        </ul>
        <aside className="mumix-cart-summary" aria-labelledby="cart-summary-title">
          <h2 id="cart-summary-title">Ringkasan pesanan</h2>
          <p>Harga dan pembayaran dikonfirmasi melalui WhatsApp.</p>
          {contact ? <a className="button" href={`${contact}?text=${encodeURIComponent(message)}`}
            target="_blank" rel="noopener noreferrer">Checkout via WhatsApp <span aria-hidden="true">→</span></a>
            : <p role="status">Checkout WhatsApp belum tersedia.</p>}
        </aside>
      </div>
      <Link href="/collections">← Lihat koleksi lainnya</Link>
    </>
  );
}
