'use client';

import { useSyncExternalStore } from 'react';
import Link from 'next/link';
import { z } from 'zod';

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
    <>
      <div className="section-heading"><h2>Koleksi tema</h2><Link href="/cart">Keranjang ({selection.length})</Link></div>
      <div className="grid">
        {themes.map(({ id, name, description }) => {
          const selected = selection.some((theme) => theme.id === id);
          return (
            <article className="theme-card panel" key={id}>
              <div className={`theme-preview ${id}`} aria-hidden="true"><span>R &amp; D</span></div>
              <div className="theme-details">
                <h3>{name}</h3><p>{description}</p>
                <button type="button" className={selected ? 'quiet' : undefined}
                  aria-pressed={selected} onClick={() => toggle(id)}>
                  {selected ? `Hapus ${name}` : `Pilih ${name}`}
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </>
  );
}

export function Cart({ themes, phone }: { themes: readonly CatalogTheme[]; phone?: string }) {
  const { selection, toggle } = useCart(themes);
  const message = ['Halo, saya ingin memesan tema undangan berikut.', '', ...selection.map(({ name }) => `- ${name}`)].join('\n');
  if (selection.length === 0) return <p>Keranjang kosong. <Link href="/">Lihat katalog tema</Link></p>;
  return (
    <>
      <ul className="records">
        {selection.map(({ id, name }) => (
          <li key={id}><strong>{name}</strong>
            <button type="button" className="quiet" onClick={() => toggle(id)}>Hapus {name}</button></li>
        ))}
      </ul>
      {phone ? <a className="button" href={`https://wa.me/${phone}?text=${encodeURIComponent(message)}`}
        target="_blank" rel="noopener noreferrer">Checkout via WhatsApp</a>
        : <p role="status">Checkout WhatsApp belum tersedia.</p>}
    </>
  );
}
