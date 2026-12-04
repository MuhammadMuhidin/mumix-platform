'use client';

import { useEffect, useRef, useState, type TouchEvent } from 'react';
import Link from 'next/link';
import { flushSync } from 'react-dom';
import { useCart } from '@/lib/cart-store';
import { CartToast } from './cart-toast';
import type { ThemeListing } from '@/themes/presentation';
import { StorefrontOrnaments } from '@/components/storefront-ornaments';
import { ThemeProductDetails, CollectionProductDialog } from './collection-product-info';

const formatPrice = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 });

export function Catalog({ themes }: { themes: ThemeListing[] }) {
  const categories = ['Semua', ...new Set(themes.map(({ category }) => category))];
  const { selection, add } = useCart(themes);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('Semua');
  const categoryList = useRef<HTMLDivElement>(null);
  const swipeStart = useRef<{ x: number; y: number } | null>(null);
  const transitionSequence = useRef(0);
  const gridRef = useRef<HTMLDivElement>(null);
  const gridAnimation = useRef<Animation | null>(null);
  const renderedCategory = useRef('Semua');
  const requestedCategory = useRef('Semua');
  const [toast, setToast] = useState<{ themeName: string }>();
  const [detailTheme, setDetailTheme] = useState('');
  const detailDialog = useRef<HTMLDialogElement>(null);
  const detailOrigin = useRef<{ trigger: HTMLButtonElement; x: number; y: number } | null>(null);

  function openDetails(name: string, trigger: HTMLButtonElement) {
    const dialog = detailDialog.current;
    if (!dialog || dialog.open) return;
    const origin = { trigger, x: window.scrollX, y: window.scrollY };
    detailOrigin.current = origin;
    trigger.focus({ preventScroll: true });
    flushSync(() => setDetailTheme(name));
    dialog.showModal();
    dialog.querySelector<HTMLElement>('#collection-product-dialog-title')?.focus({ preventScroll: true });
    const content = dialog.querySelector('.mumix-product-modal-content');
    if (content) content.scrollTop = 0;
    window.scrollTo({ left: origin.x, top: origin.y, behavior: 'instant' });
  }

  function restoreDetailsOrigin() {
    const previous = detailOrigin.current;
    detailOrigin.current = null;
    if (!previous) return;
    if (previous.trigger.isConnected) previous.trigger.focus({ preventScroll: true });
    window.scrollTo({ left: previous.x, top: previous.y, behavior: 'instant' });
  }

  function chooseCategory(next: string) {
    const previous = requestedCategory.current;
    if (next === previous) return;
    requestedCategory.current = next;

    // Animate only the catalog grid, never the document or sticky navigation.
    // Short exit/entry phases preserve swipe direction without root snapshots.
    const sequence = ++transitionSequence.current;
    gridAnimation.current?.cancel();
    gridAnimation.current = null;
    // Reversing a pending swipe cancels it before the grid changes category.
    if (next === renderedCategory.current) return;
    const grid = gridRef.current;
    if (!grid || typeof grid.animate !== 'function' ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      renderedCategory.current = next;
      setCategory(next);
      return;
    }

    const direction = categories.indexOf(next) > categories.indexOf(previous) ? 1 : -1;
    const exit = grid.animate([
      { opacity: 1, transform: 'translateX(0)' },
      { opacity: 0, transform: `translateX(${direction * -16}px)` },
    ], { duration: 110, easing: 'ease-in', fill: 'forwards' });
    gridAnimation.current = exit;

    void exit.finished.then(() => {
      if (sequence !== transitionSequence.current) return;
      renderedCategory.current = next;
      flushSync(() => setCategory(next));
      exit.cancel();
      const enter = grid.animate([
        { opacity: 0, transform: `translateX(${direction * 24}px)` },
        { opacity: 1, transform: 'translateX(0)' },
      ], { duration: 150, easing: 'ease-out' });
      gridAnimation.current = enter;
      void enter.finished.then(() => {
        if (sequence === transitionSequence.current) gridAnimation.current = null;
      }, () => {});
    }, () => {});
  }

  useEffect(() => () => {
    transitionSequence.current += 1;
    gridAnimation.current?.cancel();
  }, []);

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
    // A swipe must not activate the stretched demo link under the finger.
    event.preventDefault();
    const next = categories[categories.indexOf(requestedCategory.current) + (dx < 0 ? 1 : -1)];
    if (next) chooseCategory(next);
  }

  const search = query.trim().toLocaleLowerCase('id');
  const matches = themes.filter((theme) =>
    [theme.name, theme.code, theme.category, theme.description].some((value) => value.toLocaleLowerCase('id').includes(search)));
  const visible = category === 'Semua' ? matches : matches.filter((theme) => theme.category === category);

  return (
    <section className="shell mumix-collection" id="koleksi" aria-labelledby="collection-title">
      <StorefrontOrnaments scene="collections" />
      <div className="mumix-collection-heading">
        <span className="mumix-section-eyebrow">Desain untuk setiap kisah</span>
        <h1 id="collection-title">Koleksi undangan</h1>
        <p>Pilih desain untuk hari istimewamu atau kebutuhan pelangganmu. Pesan satu atau banyak undangan, dengan desain yang sama maupun berbeda.</p>
      </div>
      <label className="mumix-catalog-search">
        <span className="mumix-sr-only">Cari desain undangan</span>
        <input type="search" placeholder="Cari desain undangan…" value={query} onChange={(event) => setQuery(event.target.value)} />
      </label>
      <div ref={categoryList} className="mumix-category-list" role="group" aria-label="Kategori undangan">
        {categories.map((name) => (
          <button type="button" className="quiet" key={name} aria-pressed={category === name} onClick={() => chooseCategory(name)}>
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
        <div ref={gridRef} className="mumix-catalog-grid">
          {visible.map(({ id, name, code, category, description, originalPrice, price, previewBride, previewGroom }, index) => {
            const selected = selection.some((theme) => theme.id === id);
            return (
              <article className="mumix-theme-card" key={id}
                style={{ animationDelay: (Math.min(index, 5) * 45) + 'ms' }}>
                <div className={`mumix-catalog-art mumix-art--${id}`} aria-hidden="true">
                  <span className="mumix-art-category">{category}</span>
                  <span className="mumix-phone-mockup">
                    <span className="mumix-phone-screen">
                      <span className="mumix-phone-couple">
                        <span>{previewBride}</span>
                        <span className="mumix-phone-ampersand">&amp;</span>
                        <span>{previewGroom}</span>
                      </span>
                    </span>
                    <span className="mumix-phone-island" />
                  </span>
                </div>
                <div className="mumix-card-details">
                  <span className="mumix-theme-code">{code}</span>
                  <h2><Link href={`/demo/${id}`} className="mumix-card-demo-link" aria-label={`Lihat demo ${name}`}>{name}</Link></h2>
                  <p>{description}</p>
                  <p className="mumix-price"><s>{formatPrice.format(originalPrice)}</s><strong>{formatPrice.format(price)}</strong></p>
                  <ThemeProductDetails onOpen={trigger => openDetails(name, trigger)} />
                  {selected ? <span className="mumix-in-cart" role="status">✓ Sudah di keranjang ({selection.find(theme => theme.id === id)?.quantity ?? 1})</span>
                    : <button type="button" className="mumix-add-to-cart" onClick={() => { add(id); setToast({ themeName: name }); }}>Masukkan keranjang</button>}
                </div>
              </article>
            );
          })}
        </div>
      </div>
      <CollectionProductDialog dialogRef={detailDialog} themeName={detailTheme} onClose={restoreDetailsOrigin} />
      {toast && <CartToast message={toast.themeName + ' ditambahkan ke keranjang'} href="/cart" linkLabel="Lihat keranjang" onClose={() => setToast(undefined)} />}
    </section>
  );
}
