import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { VelvetAtmosphere } from './ambient-scene';

describe('velvet-rose floral artwork', () => {
  it('renders decorative rose petals and foliage on the cover without text or controls', () => {
    const html = renderToStaticMarkup(<VelvetAtmosphere />);
    expect(html).toContain('class="velvet-rose-art" aria-hidden="true"');
    expect(html).toContain('class="velvet-rose-art__bloom"');
    expect(html).toContain('class="velvet-rose-art__heart"');
    expect(html.match(/class="velvet-rose-art__petal /g)).toHaveLength(3);
    expect(html.match(/class="theme-atmosphere-item /g)).toHaveLength(34);
    expect(html).not.toContain('velvet-cake-art');
    expect(html).not.toContain('<button');
    expect(html).not.toContain('<text');
    expect(html).not.toContain('tabindex');
  });

  it.each(['salam', 'kisah', 'mempelai', 'galeri', 'acara', 'ucapan', 'hadiah', 'penutup'])(
    'renders one rose illustration and 16 original motifs in chapter %s',
    chapter => {
      const html = renderToStaticMarkup(<VelvetAtmosphere chapter={chapter} />);
      expect(html).toContain('data-chapter="' + chapter + '"');
      expect(html.match(/class="theme-atmosphere-item /g)).toHaveLength(16);
      expect(html.match(/class="velvet-rose-art"/g)).toHaveLength(1);
      expect(html).not.toContain('velvet-cake-art');
    },
  );
});
