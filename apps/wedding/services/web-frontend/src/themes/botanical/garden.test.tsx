import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { BotanicalAtmosphere } from './ambient-scene';
import { motionRules } from './motion';

describe('Botanical living garden', () => {
  it('renders distinct inert chapter scenery with the desktop motif budget', () => {
    const chapters = ['salam', 'mempelai', 'acara', 'galeri', 'kisah', 'ucapan', 'hadiah', 'penutup'];
    const scenes = chapters.map(chapter => renderToStaticMarkup(<BotanicalAtmosphere chapter={chapter} />));
    for (const [index, scene] of scenes.entries()) {
      expect(scene).toContain('data-chapter="' + chapters[index] + '"');
      expect(scene).toContain('aria-hidden="true"');
      expect(scene.match(/class="theme-atmosphere-item theme-atmosphere-item--/g)).toHaveLength(16);
      expect(scene).toContain('theme-atmosphere-item--sprig');
    }
    expect(scenes[0]).toContain('theme-atmosphere-item--flower');
    expect(scenes[1]).toContain('theme-atmosphere-item--butterfly');
    expect(scenes[7]).toContain('theme-atmosphere-item--glint');
    expect(renderToStaticMarkup(<BotanicalAtmosphere />).match(/class="theme-atmosphere-item theme-atmosphere-item--/g)).toHaveLength(30);
  });

  it('never attaches reveal animations to photos, media frames or the fixed navigation', () => {
    expect(motionRules).toHaveLength(10);
    for (const rule of motionRules) {
      expect(rule.selector).not.toMatch(/\b(?:img|figure|video)\b|experience-nav/);
    }
  });
});

describe('Enchanted Botanical Garden art direction', () => {
  it('ships distinct self-contained botanical assets without external resources', () => {
    const css = readFileSync(new URL('./enchanted-garden.css', import.meta.url), 'utf8');
    const assets = ['bouquet', 'divider', 'gate', 'vine', 'gift'];
    const graphics = assets.map(name => {
      const filename = 'botanical-' + name + '.svg';
      expect(css).toContain('/storefront/ornaments/' + filename);
      const svg = readFileSync(new URL('../../../public/storefront/ornaments/' + filename, import.meta.url), 'utf8');
      expect(svg).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox=/);
      expect(svg).not.toMatch(/<(?:script|image|foreignObject)\b|(?:href|src)=/i);
      return svg;
    });
    expect(new Set(graphics).size).toBe(assets.length);
  });
});
