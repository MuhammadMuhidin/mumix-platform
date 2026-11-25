'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { MAX_THEME_QUANTITY, useCart } from '@/lib/cart-store';
import { productTerms } from '@/lib/collection-product';
import { CartToast } from './cart-toast';
import type { ThemeListing } from '@/themes/presentation';

const formatPrice = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 });

export function Cart({ contact, themes }: { contact?: string; themes: ThemeListing[] }) {
  const { selection, count, remove, setQuantity } = useCart(themes);
  const [removedTheme, setRemovedTheme] = useState<{ id: string; name: string; quantity: number }>();
  const subtotal = selection.reduce((sum, theme) => sum + theme.originalPrice * theme.quantity, 0);
  const total = selection.reduce((sum, theme) => sum + theme.price * theme.quantity, 0);
  const savings = subtotal - total;
  const message = [
    'Halo, saya ingin memesan tema undangan berikut.',
    '',
    ...selection.map(({ name, price, quantity }) => `- ${name}: ${quantity} undangan × ${formatPrice.format(price)} = ${formatPrice.format(price * quantity)}`),
    `Jumlah undangan: ${count}`,
    '',
    `Total pesanan: ${formatPrice.format(total)}`,
  ].join('\n');

  useEffect(() => {
    if (!removedTheme) return;
    const timeout = window.setTimeout(() => setRemovedTheme(undefined), 8000);
    return () => window.clearTimeout(timeout);
  }, [removedTheme]);

  function removeTheme(id: (typeof selection)[number]['id'], name: string, quantity: number) {
    remove(id);
    setRemovedTheme({ id, name, quantity });
  }

  return (
    <>
      {selection.length === 0 ? (
        <section className="mumix-cart-empty">
          <div className="mumix-cart-empty-art" aria-hidden="true">
            <svg width="64" height="64" viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
              <path d="M13 23h38l4 31H9l4-31Z" />
              <path d="M23 27v-9a9 9 0 0 1 18 0v9M24 39l8 6 8-6M24 39c0-5 6-5 8-1 2-4 8-4 8 1" />
              <path d="M5 15h8M9 11v8M52 8h7M55.5 4.5v7" />
            </svg>
          </div>
          <h2>Keranjang kosong</h2>
          <p>Pilih tema undangan untuk memulai pesananmu.</p>
          <Link className="button" href="/collections">Lihat koleksi</Link>
        </section>
      ) : (
        <>
          <div className="mumix-cart-toolbar">
            <p className="mumix-cart-count" role="status">{count} undangan di keranjang.</p>
          </div>
          <div className="mumix-cart-grid">
            <ul className="mumix-cart-items">
              {selection.map(({ id, name, originalPrice, price, quantity }) => (
                <li key={id}>
                  <Link href={'/demo/' + id} className="mumix-cart-theme-link" aria-label={'Lihat demo ' + name}>
                    <span className={`mumix-cart-thumbnail mumix-art--${id}`} aria-hidden="true" />
                    <div className="mumix-cart-item-info">
                      <h2>{name}</h2>
                      <p className="mumix-cart-item-price">
                        <s><span className="mumix-sr-only">Harga awal: </span>{formatPrice.format(originalPrice)}</s>
                        <strong><span className="mumix-sr-only">Harga: </span>{formatPrice.format(price)}</strong><span> / undangan</span>
                      </p>
                    </div>
                  </Link>
                  <div className="mumix-cart-quantity">
                    <div className="mumix-cart-stepper" role="group" aria-label={'Jumlah undangan ' + name}>
                      <button type="button" className="quiet" aria-label={'Kurangi jumlah ' + name} disabled={quantity <= 1} onClick={() => setQuantity(id, quantity - 1)}>−</button>
                      <output aria-live="polite" aria-label={'Jumlah ' + name}>{quantity}</output>
                      <button type="button" className="quiet" aria-label={'Tambah jumlah ' + name} disabled={quantity >= MAX_THEME_QUANTITY} onClick={() => setQuantity(id, quantity + 1)}>+</button>
                    </div>
                    <span className="mumix-cart-line-total">{formatPrice.format(price * quantity)}</span>
                  </div>
                  <button type="button" className="mumix-cart-remove quiet" aria-label={'Hapus ' + name} onClick={() => removeTheme(id, name, quantity)}>
                    <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7" />
                    </svg>
                  </button>
                </li>
              ))}
            </ul>
            <aside className="mumix-cart-summary" aria-labelledby="cart-summary-title">
              <h2 id="cart-summary-title">Ringkasan pesanan</h2>
              <dl className="mumix-cart-breakdown">
                <div>
                  <dt>Subtotal ({count} undangan)</dt>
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
              <p className="mumix-cart-multi-note">Butuh undangan untuk beberapa pasangan? Tambahkan jumlah pesanan. Setiap undangan memiliki data dan tautan tersendiri.</p>
              <div className="mumix-cart-terms">
                <p className="mumix-cart-all-in"><span aria-hidden="true">✓</span> {productTerms.priceShort}</p>
                <p className="mumix-cart-active-period">{productTerms.activePeriod}</p>
              </div>
              {contact ? <a className="button" href={contact + '?text=' + encodeURIComponent(message)}
                target="_blank" rel="noopener noreferrer">Checkout via WhatsApp <span aria-hidden="true">→</span></a>
                : <p role="status">Checkout WhatsApp belum tersedia.</p>}
              <p className="mumix-cart-payment-note">{productTerms.paymentShort}</p>
            </aside>
          </div>
          <Link href="/collections">← Lihat koleksi lainnya</Link>
        </>
      )}
      {removedTheme && <CartToast message={removedTheme.name + ' dihapus dari keranjang'} href="/collections" linkLabel="Lihat koleksi"
        action={{ label: 'Urungkan', onClick: () => { setQuantity(removedTheme.id, (selection.find(theme => theme.id === removedTheme.id)?.quantity ?? 0) + removedTheme.quantity); setRemovedTheme(undefined); } }}
        onClose={() => setRemovedTheme(undefined)} />}
    </>
  );
}
