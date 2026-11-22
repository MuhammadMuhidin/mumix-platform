'use client';

import { useEffect, useRef, useState, type TouchEvent } from 'react';
import Link from 'next/link';
import { useCart } from '@/lib/cart-store';
import { themeCatalog } from '@/themes/catalog';

const categories = ['Semua', ...new Set(themeCatalog.map(({ category }) => category))];
const formatPrice = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 });

export function Catalog() {
  const { selection, add } = useCart();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('Semua');
  const categoryList = useRef<HTMLDivElement>(null);
  const swipeStart = useRef<{ x: number; y: number } | null>(null);
  const [toast, setToast] = useState<{ themeName: string }>();

  useEffect(() => {
    if (!toast) return;
    const timeout = window.setTimeout(() => setToast(undefined), 3000);
    return () => window.clearTimeout(timeout);
  }, [toast]);

  useEffect(() => {
    const list = categoryList.current;
    const active = list?.querySelector('[aria-pressed="true"]');
    if (!list || !active) return;
    const bounds = list.getBoundingClientRect();
    const chip = active.getBoundingClientRect();
    if (chip.left < bounds.left) list.scrollLeft += chip.left - bounds.left;
    if (chip.right > bounds.right) list.scrollLeft += chip.right - bounds.right;
  }, [category]);

  function finishSwipe(event: TouchEvent<HTMLDivElement>) {
    const start = swipeStart.current;
    swipeStart.current = null;
    const touch = event.changedTouches[0];
    if (!start || !touch || event.touches.length) return;
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (Math.abs(dx) < 56 || Math.abs(dx) < 1.5 * Math.abs(dy)) return;
    setCategory((current) => categories[categories.indexOf(current) + (dx < 0 ? 1 : -1)] ?? current);
  }

  const search = query.trim().toLocaleLowerCase('id');
  const matches = themeCatalog.filter((theme) =>
    [theme.name, theme.code, theme.category, theme.description].some((value) => value.toLocaleLowerCase('id').includes(search)));
  const visible = category === 'Semua' ? matches : matches.filter((theme) => theme.category === category);

  return (
    <section className="shell mumix-collection" id="koleksi" aria-labelledby="collection-title">
      <h1 id="collection-title">Koleksi undangan</h1>
      <label className="mumix-catalog-search">
        <span className="mumix-sr-only">Cari desain undangan</span>
        <input type="search" placeholder="Cari desain undangan…" value={query} onChange={(event) => setQuery(event.target.value)} />
      </label>
      <div ref={categoryList} className="mumix-category-list" role="group" aria-label="Kategori undangan">
        {categories.map((name) => (
          <button type="button" className="quiet" key={name} aria-pressed={category === name} onClick={() => setCategory(name)}>
            {name} <small>{name === 'Semua' ? matches.length : matches.filter((theme) => theme.category === name).length}</small>
          </button>
        ))}
      </div>
      <div
        onTouchStart={(event) => {
          const touch = event.touches[0];
          swipeStart.current = event.touches.length === 1 ? { x: touch.clientX, y: touch.clientY } : null;
        }}
        onTouchEnd={finishSwipe}
        onTouchCancel={() => { swipeStart.current = null; }}
      >
        <p className={visible.length ? 'mumix-sr-only' : undefined} role="status">
          {visible.length ? `${visible.length} desain ditemukan` : 'Tidak ada desain yang cocok.'}
        </p>
        <div className="mumix-catalog-grid">
          {visible.map(({ id, name, code, category, description, originalPrice, price }) => {
            const selected = selection.some((theme) => theme.id === id);
            return (
              <article className="mumix-theme-card" key={id}>
                <Link className={`mumix-catalog-art mumix-art--${id}`} href={`/demo/${id}`} aria-label={`Lihat demo ${name}`}>
                  <span className="mumix-art-category">{category}</span>
                  <span className="mumix-art-screens" aria-hidden="true">
                    <span>Acara</span><span>Laras<br />&amp; Bima</span><span>Galeri</span>
                  </span>
                </Link>
                <div className="mumix-card-details">
                  <span className="mumix-theme-code">{code}</span>
                  <h2>{name}</h2>
                  <p>{description}</p>
                  <p className="mumix-price"><s>{formatPrice.format(originalPrice)}</s><strong>{formatPrice.format(price)}</strong></p>
                  {selected ? <span className="mumix-in-cart" role="status">✓ Sudah di keranjang</span>
                    : <button type="button" onClick={() => { add(id); setToast({ themeName: name }); }}>Masukkan keranjang</button>}
                </div>
              </article>
            );
          })}
        </div>
      </div>
      {toast && <div className="mumix-cart-toast" role="status">
        <span>{toast.themeName} ditambahkan ke keranjang</span>
        <Link href="/cart">Lihat keranjang</Link>
        <button type="button" className="quiet" aria-label="Tutup notifikasi" onClick={() => setToast(undefined)}>×</button>
      </div>}
    </section>
  );
}
