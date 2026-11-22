import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { getTheme, renderTheme, themeCatalog } from './index';
import type { ThemeContent } from './contract';
import { themeLabels } from './presentation';
import { motionRules as botanicalMotion } from './botanical/motion';
import { motionRules as nocturneMotion } from './nocturne/motion';
import { motionRules as velvetMotion } from './velvet-rose/motion';
import { motionRules as jawaMotion } from './puspa-jawa/motion';
import { motionRules as ivoryMotion } from './ivory-studio/motion';
import { motionRules as azuraMotion } from './azura/motion';

const content: ThemeContent = {
  bride: 'Laras', groom: 'Bima',
  family: { brideFather: 'Hendra', brideMother: 'Ratna', brideChildOrder: 'pertama', groomFather: 'Ahmad', groomMother: 'Siti', groomChildOrder: 'kedua' },
  events: [{ title: 'Akad', date: '2027-06-12', time: '11:00', venue: 'Pendopo', address: 'Jakarta' }],
  story: 'Pertemuan\nCerita pertama', gift: { bank: 'Bank', account: '123', holder: 'Laras' },
  media: [],
};
const labels = themeLabels.parse(Object.fromEntries(
  Object.keys(themeLabels.shape).map(key => [key, 'DATA_DB_' + key]),
));
const effects = [botanicalMotion, nocturneMotion, velvetMotion, jawaMotion, ivoryMotion, azuraMotion];

describe('independent theme experiences', () => {
  it('menerima label tambahan khusus tema dari database tanpa menambah field global', () => {
    const result = themeLabels.safeParse({ ...labels, uniqueThemeCaption: 'TEKS_DARI_DB' });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.uniqueThemeCaption).toBe('TEKS_DARI_DB');
  });

  it('memisahkan 10 animasi unik di folder masing-masing tema', () => {
    const names = effects.flatMap(entries => entries.map(entry => entry.name));
    expect(effects).toHaveLength(themeCatalog.length);
    for (const entries of effects) {
      expect(entries).toHaveLength(10);
      expect(new Set(entries.map(entry => entry.name)).size).toBe(10);
      for (const entry of entries) expect(entry.selector.length).toBeGreaterThan(0);
    }
    expect(new Set(names).size).toBe(60);
  });

  it('merender semua tema dengan isi dan label yang disediakan, tanpa teks bawaan tema', async () => {
    const markup = await Promise.all(themeCatalog.map(async theme => {
      expect(getTheme(theme.id)).toBeDefined();
      const rendered = await renderTheme(theme.id, {
        content, labels, slug: 'example', guestName: 'Tamu', children: <div>RSVP</div>,
      });
      const html = renderToStaticMarkup(rendered);
      for (const token of [content.bride, content.groom, labels.eventsHeading, labels.coverEyebrow, labels.openingButton, 'RSVP', 'Pendopo']) {
        expect(html).toContain(token);
      }
      expect(html).toContain(labels.heroTagline);
      expect(html).toContain(labels.presenceEyebrow);
      expect(html).not.toContain('Kehadiran Anda Berarti');
      expect(html).not.toContain('Acara Pernikahan');
      expect(html).not.toContain('Buka Undangan');
      return html;
    }));
    expect(new Set(markup).size).toBe(themeCatalog.length);
  });

  it('menolak renderer yang tidak terdaftar', async () => {
    await expect(renderTheme('invalid-theme', { content, labels, slug: 'x', guestName: 'x', children: null })).rejects.toThrow();
  });
});
