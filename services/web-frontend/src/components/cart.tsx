'use client';

import { useSyncExternalStore } from 'react';
import Link from 'next/link';
import { z } from 'zod';
import { ThemePreview } from './theme-preview';

interface CatalogTheme {
  id: string;
  name: string;
  description: string;
}

const storageKey = 'temu-janji-cart';
const changeEvent = 'temu-janji-cart-change';
const schema = z.array(z.string());

function subscribe(callback: () => void) {
  addEventListener('storage', callback);
  addEventListener(changeEvent, callback);
  return () => {
    removeEventListener('storage', callback);
    removeEventListener(changeEvent, callback);
  };
}

let fallback = '[]';
function snapshot() {
  try {
    return localStorage.getItem(storageKey) ?? fallback;
  } catch {
    return fallback;
  }
}

function useCart(themes: readonly CatalogTheme[]) {
  const stored = useSyncExternalStore(subscribe, snapshot, () => '[]');
  let ids: string[] = [];
  try {
    const parsed = schema.safeParse(JSON.parse(stored));
    if (parsed.success) ids = parsed.data;
  } catch {
    // A malformed browser cache is treated as an empty cart.
  }
  const selection = themes.filter(({ id }) => ids.includes(id));

  function toggle(id: string) {
    const active = selection.map((item) => item.id);
    fallback = JSON.stringify(active.includes(id) ? active.filter((item) => item !== id) : [...active, id]);
    try {
      localStorage.setItem(storageKey, fallback);
    } catch {
      // Keep the cart available for this browser session if storage is blocked.
    }
    dispatchEvent(new Event(changeEvent));
  }
  return { selection, toggle };
}

export function Catalog({ themes }: { themes: readonly CatalogTheme[] }) {
  const { selection, toggle } = useCart(themes);
  return (
    <section className="shell mumix-collection" id="koleksi" aria-labelledby="collection-title">
      <div className="section-heading">
        <h2 id="collection-title">Koleksi undangan</h2>
        <Link href="/cart"><span aria-live="polite">Keranjang ({selection.length})</span></Link>
      </div>
      <div className="grid">
        {themes.map(({ id, name, description }) => {
          const selected = selection.some((theme) => theme.id === id);
          return (
            <article className="mumix-theme-card" key={id}>
              <ThemePreview id={id} />
              <div className="mumix-card-details">
                <h3>{name}</h3>
                <p>{description}</p>
                <div className="actions">
                  <Link href={`/demo/${id}`}>Lihat demo <span className="mumix-sr-only">{name}</span></Link>
                  <button type="button" className="quiet" aria-pressed={selected} onClick={() => toggle(id)}>
                    {selected ? `Hapus ${name}` : `Pilih ${name}`}
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}

export function Cart({ themes, contact }: { themes: readonly CatalogTheme[]; contact?: string }) {
  const { selection, toggle } = useCart(themes);
  const message = ['Halo, saya ingin memesan tema undangan berikut.', '', ...selection.map(({ name }) => `- ${name}`)].join('\n');

  if (selection.length === 0) {
    return (
      <section className="mumix-cart-empty">
        <h2>Keranjang kosong</h2>
        <p>Pilih tema undangan untuk memulai pesananmu.</p>
        <Link className="button" href="/#koleksi">Lihat koleksi</Link>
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
                  <button type="button" className="quiet" onClick={() => toggle(id)}>Hapus {name}</button>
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
      <Link href="/#koleksi">← Lihat koleksi lainnya</Link>
    </>
  );
}
