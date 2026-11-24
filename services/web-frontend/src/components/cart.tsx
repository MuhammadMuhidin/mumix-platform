'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useCart } from '@/lib/cart-store';
import { productTerms } from '@/lib/collection-product';
import { ThemePreview } from './theme-preview';
import { CartToast } from './cart-toast';
import type { ThemeListing } from '@/themes/presentation';

const formatPrice = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 });

export function Cart({ contact, themes }: { contact?: string; themes: ThemeListing[] }) {
  const { selection, remove } = useCart(themes);
  const [removedTheme, setRemovedTheme] = useState<string>();
  const subtotal = selection.reduce((sum, theme) => sum + theme.originalPrice, 0);
  const total = selection.reduce((sum, theme) => sum + theme.price, 0);
  const savings = subtotal - total;
  const message = ['Halo, saya ingin memesan tema undangan berikut.', '', ...selection.map(({ name }) => '- ' + name)].join('\n');

  useEffect(() => {
    if (!removedTheme) return;
    const timeout = window.setTimeout(() => setRemovedTheme(undefined), 3000);
    return () => window.clearTimeout(timeout);
  }, [removedTheme]);

  function removeTheme(id: (typeof selection)[number]['id'], name: string) {
    remove(id);
    setRemovedTheme(name);
  }

  return (
    <>
      {selection.length === 0 ? (
        <section className="mumix-cart-empty">
          <h2>Keranjang kosong</h2>
          <p>Pilih tema undangan untuk memulai pesananmu.</p>
          <Link className="button" href="/collections">Lihat koleksi</Link>
        </section>
      ) : (
        <>
          <p className="mumix-cart-count" role="status">{selection.length} tema di keranjang.</p>
          <div className="mumix-cart-grid">
            <ul className="mumix-cart-items">
              {selection.map(({ id, name, previewBride, previewGroom, previewCaption }) => (
                <li key={id}>
                  <ThemePreview id={id} couple={`${previewBride} & ${previewGroom}`} caption={previewCaption} />
                  <div>
                    <h2>{name}</h2>
                    <p>Undangan website</p>
                    <div className="actions">
                      <Link href={'/demo/' + id}>Lihat demo <span className="mumix-sr-only">{name}</span></Link>
                      <button type="button" className="quiet" onClick={() => removeTheme(id, name)}>Hapus {name}</button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
            <aside className="mumix-cart-summary" aria-labelledby="cart-summary-title">
              <h2 id="cart-summary-title">Ringkasan pesanan</h2>
              <dl className="mumix-cart-breakdown">
                <div>
                  <dt>Subtotal ({selection.length} tema)</dt>
                  <dd>{formatPrice.format(subtotal)}</dd>
                </div>
                {savings > 0 && <div className="mumix-cart-savings">
                  <dt>Hemat</dt>
                  <dd>−{formatPrice.format(savings)}</dd>
                </div>}
                <div className="mumix-cart-total">
                  <dt>Total pesanan</dt>
                  <dd aria-live="polite">{formatPrice.format(total)}</dd>
                </div>
              </dl>
              <p className="mumix-cart-all-in"><span aria-hidden="true">✓</span> {productTerms.priceShort}</p>
              {contact ? <a className="button" href={contact + '?text=' + encodeURIComponent(message)}
                target="_blank" rel="noopener noreferrer">Checkout via WhatsApp <span aria-hidden="true">→</span></a>
                : <p role="status">Checkout WhatsApp belum tersedia.</p>}
              <p className="mumix-cart-payment-note">{productTerms.paymentShort}</p>
            </aside>
          </div>
          <Link href="/collections">← Lihat koleksi lainnya</Link>
        </>
      )}
      {removedTheme && <CartToast message={removedTheme + ' dihapus dari keranjang'} href="/collections" linkLabel="Lihat koleksi" onClose={() => setRemovedTheme(undefined)} />}
    </>
  );
}
