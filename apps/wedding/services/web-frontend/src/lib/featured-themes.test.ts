import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { selectFeaturedThemes } from './featured-themes';
import type { ThemeListing } from '@/themes/presentation';

function theme(id: string, price: number): ThemeListing {
  return {
    id, name: 'Tema ' + id, code: id, category: 'Klasik',
    description: 'Contoh tema', originalPrice: price + 10000, price,
    previewBride: 'Laras', previewGroom: 'Bima',
    previewEventsLabel: 'Acara', previewGalleryLabel: 'Galeri',
    previewCaption: '',
  };
}

describe('storefront editorial landing', () => {
  it('only highlights listed active themes, retaining all prices and names from the catalog', () => {
    const result = selectFeaturedThemes([
      theme('ivory-studio', 45000),
      theme('unlisted-theme', 80000),
      theme('botanical', 31000),
    ]);
    expect(result.map(item => item.id)).toEqual(['botanical', 'ivory-studio']);
    expect(result.map(item => item.price)).toEqual([31000, 45000]);
    expect(result.map(item => item.name)).toEqual(['Tema botanical', 'Tema ivory-studio']);
    expect(result.map(item => item.variant)).toEqual(['botanical', 'ivory']);
  });

  it('does not display inactive or absent themes as live demo links', () => {
    expect(selectFeaturedThemes([])).toEqual([]);
    expect(selectFeaturedThemes([theme('unlisted-theme', 10000)])).toEqual([]);
  });

  it('shares catalog cover artwork with featured cards and the floating demo thumbnail', () => {
    const page = readFileSync(new URL('../components/home-landing.tsx', import.meta.url), 'utf8');
    const catalog = readFileSync(new URL('../components/catalog.tsx', import.meta.url), 'utf8');
    const css = readFileSync(new URL('../app/landing.css', import.meta.url), 'utf8');
    const storefront = readFileSync(new URL('../app/storefront.css', import.meta.url), 'utf8');
    expect(page).toContain('mumix-art--${theme.id}');
    expect(page).toContain('mumix-art--${featuredPreviews[0].id}');
    expect(catalog).toContain('mumix-art--${id}');
    expect(css).toContain('background-image: var(--art-image)');
    expect(css).toContain('background: var(--art-image) center / cover');
    for (const id of ['botanical', 'nocturne', 'velvet-rose', 'puspa-jawa', 'ivory-studio', 'azura']) {
      expect(storefront).toContain(`.mumix-art--${id} {\n  --art-image: url('/storefront/demo-id-2026-${id}-cover.webp?v=hd-hijab-101');`);
    }
  });

  it('keeps accessible sections, working collection links and reduced-motion rules', () => {
    const page = readFileSync(new URL('../components/home-landing.tsx', import.meta.url), 'utf8');
    const css = readFileSync(new URL('../app/landing.css', import.meta.url), 'utf8');
    const storefront = readFileSync(new URL('../app/storefront-design.css', import.meta.url), 'utf8');
    expect(page).toContain('href="/collections"');
    expect(page).toContain('aria-label="Pratinjau tema unggulan"');
    expect(page).toContain('rupiah.format(theme.price)');
    for (const id of ['home-feature-title', 'home-proof-title', 'home-steps-title', 'home-faq-title', 'home-final-title']) {
      expect(page).toContain('id="' + id + '"');
    }
    expect(page).toContain('{canOrder &&');
    expect(css).toContain('@media (max-width:44rem)');
    expect(css).toContain('@media (prefers-reduced-motion:reduce)');
    expect(css).toContain('scroll-snap-type: x mandatory');
    expect(storefront).toContain('.mumix-store-navigation');
    expect(storefront).not.toContain('.invitation.');
  });
});
