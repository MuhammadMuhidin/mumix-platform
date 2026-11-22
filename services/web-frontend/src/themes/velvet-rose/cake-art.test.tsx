import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { VelvetAtmosphere } from './ambient-scene';

describe('velvet-rose cake artwork', () => {
  it('renders a decorative SVG slice on the cover with no visible text or controls', () => {
    const html = renderToStaticMarkup(<VelvetAtmosphere />);
    expect(html).toContain('class="velvet-cake-art"');
    expect(html).toContain('class="velvet-cake-art__slice"');
    expect(html).toContain('class="velvet-cake-art__berry"');
    expect(html).toContain('aria-hidden="true"');
    expect(html).not.toContain('<button');
    expect(html).not.toContain('<text');
    expect(html).not.toContain('tabindex');
  });

  it.each(['salam', 'kisah', 'mempelai', 'galeri', 'acara', 'ucapan', 'hadiah', 'penutup'])(
    'keeps the cake art and 16 original motifs in chapter %s',
    chapter => {
      const html = renderToStaticMarkup(<VelvetAtmosphere chapter={chapter} />);
      expect(html).toContain('data-chapter="' + chapter + '"');
      expect(html.match(/class="theme-atmosphere-item /g)).toHaveLength(16);
      expect(html.match(/class="velvet-cake-art"/g)).toHaveLength(1);
    },
  );
});
