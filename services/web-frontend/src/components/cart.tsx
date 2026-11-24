'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useCart } from '@/lib/cart-store';
import { productTerms } from '@/lib/collection-product';
import { ThemePreview } from './theme-preview';
import type { ThemeListing } from '@/themes/presentation';

export function Cart({ contact, themes }: { contact?: string; themes: ThemeListing[] }) {
  const { selection, remove } = useCart(themes);
  const [removedTheme, setRemovedTheme] = useState<string>();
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
              <p>{productTerms.price}</p>
              <p>{productTerms.payment}</p>
              {contact ? <a className="button" href={contact + '?text=' + encodeURIComponent(message)}
                target="_blank" rel="noopener noreferrer">Checkout via WhatsApp <span aria-hidden="true">→</span></a>
                : <p role="status">Checkout WhatsApp belum tersedia.</p>}
            </aside>
          </div>
          <Link href="/collections">← Lihat koleksi lainnya</Link>
        </>
      )}
      {removedTheme && (
        <div className="mumix-cart-toast" role="status">
          <span>{removedTheme} dihapus dari keranjang</span>
          <Link href="/collections">Lihat koleksi</Link>
          <button type="button" className="quiet" aria-label="Tutup notifikasi"
            onClick={() => setRemovedTheme(undefined)}>×</button>
        </div>
      )}
    </>
  );
}
