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
