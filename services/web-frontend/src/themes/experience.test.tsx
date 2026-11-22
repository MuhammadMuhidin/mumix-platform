import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { getTheme, themeCatalog } from './index';
import type { ThemeContent } from './contract';
import { motionPresets } from './motion-presets';

const content: ThemeContent = {
  bride: 'Laras', groom: 'Bima',
  family: { brideFather: 'Hendra', brideMother: 'Ratna', brideChildOrder: 'pertama', groomFather: 'Ahmad', groomMother: 'Siti', groomChildOrder: 'kedua' },
  events: [{ title: 'Akad', date: '2027-06-12', time: '11:00', venue: 'Pendopo', address: 'Jakarta' }],
  story: 'Pertemuan\nCerita pertama', gift: { bank: 'Bank', account: '123', holder: 'Laras' },
  media: [],
};
describe('independent theme experiences', () => {
  it('memiliki sepuluh animasi berbeda untuk setiap tema', () => {
    const allNames = new Set<string>();
    for (const { id } of themeCatalog) {
      const entries = motionPresets[id];
      expect(entries).toHaveLength(10);
      expect(new Set(entries.map(entry => entry.name)).size).toBe(10);
      for (const entry of entries) {
        expect(entry.selector.length).toBeGreaterThan(0);
        expect(allNames.has(entry.name)).toBe(false);
        allNames.add(entry.name);
      }
    }
    expect(allNames.size).toBe(60);
  });

  it('renders all six independently with common business content', () => {
    const markup = themeCatalog.map(theme => {
      const result = getTheme(theme.id);
      expect(result).toBeDefined();
      const html = renderToStaticMarkup(result!.render({content,slug:'example',guestName:'Tamu',children:<div>RSVP</div>}));
      for (const token of ['Laras', 'Bima', 'Acara Pernikahan', 'RSVP', 'Pendopo']) expect(html).toContain(token);
      return html;
    });
    expect(new Set(markup).size).toBe(6);
  });
  it('menampilkan teks pengantar tema dalam bahasa Indonesia', () => {
    const larangan = [
      'The Wedding Of', 'Save the date', 'Our memories', 'Our story',
      'With love', 'With gratitude', 'Your presence matters',
      'An Evening to Remember', 'Letters of Love', 'A Story in Two Names',
      'Together, Wherever', 'THE WEDDING EDITION', 'POSTCARD',
    ];
    for (const theme of themeCatalog) {
      const render = getTheme(theme.id)?.render;
      expect(render).toBeDefined();
      const html = renderToStaticMarkup(render!({
        content, slug: 'contoh', guestName: 'Tamu Undangan',
        children: <p>Konfirmasi Kehadiran</p>,
      }));
      for (const frasa of larangan) expect(html).not.toContain(frasa);
      expect(html).toContain('Undangan Pernikahan');
      expect(html).toContain('Kehadiran Anda Berarti');
    }
  });
});
