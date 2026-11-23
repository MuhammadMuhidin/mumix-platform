import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { renderTheme, themeCatalog } from './index';
import { themeLabels } from './presentation';
import type { ThemeContent } from './contract';

const labels = themeLabels.parse(Object.fromEntries(
  Object.keys(themeLabels.shape).map(key => [key, 'DB_' + key]),
));

const content: ThemeContent = {
  bride: 'Laras', groom: 'Bima',
  family: {
    brideFather: 'Hendra', brideMother: 'Ratna', brideChildOrder: 'pertama',
    groomFather: 'Ahmad', groomMother: 'Siti', groomChildOrder: 'kedua',
  },
  events: [{ title: 'Akad', date: '2027-06-12', time: '11:00', venue: 'Pendopo', address: 'Bogor' }],
  story: 'Pertama Bertemu', gift: { bank: '', account: '', holder: '' }, media: [],
  welcome: 'Sambutan dari pelanggan.',
  prayer: 'Doa pernikahan dari pelanggan.',
  verse: { text: 'Teks ayat', translation: 'Makna ayat', source: 'Sumber ayat' },
};

async function markup(themeId: string, values: ThemeContent, demo: boolean) {
  return renderToStaticMarkup(await renderTheme(themeId, {
    content: values, labels, guestName: 'Tamu', slug: demo ? '' : 'undangan-live',
    initiallyOpen: true, children: null,
  }));
}

function firstSection(html: string) {
  const open = html.slice(html.indexOf('class="invitation-open-content"'));
  const section = open.match(/<section\b[^>]*\bid="([^"]+)"/);
  return { id: section?.[1], html: open };
}

describe('standar sambutan semua tema', () => {
  it('menampilkan Selamat Datang lalu ayat/doa sebagai section pertama, identik demo dan LIVE', async () => {
    const { welcome, prayer, verse } = content;
    if (!welcome || !prayer || !verse) throw new Error('Data contoh sambutan tidak lengkap.');
    for (const theme of themeCatalog) {
      const results = await Promise.all([true, false].map(demo => markup(theme.id, content, demo)));
      expect(results[0]).toBe(results[1]);
      for (const html of results) {
        const first = firstSection(html);
        expect(first.id).toBe('salam');
        expect(html).not.toContain('id="doa"');
        expect(html.match(/id="salam"/g)).toHaveLength(1);

        const start = first.html.indexOf('id="salam"');
        const intro = first.html.slice(start, first.html.indexOf('</section>', start));
        const positions = [
          intro.indexOf('<h2>' + labels.welcomeHeading + '</h2>'),
          intro.indexOf(welcome),
          intro.indexOf('<h2>' + labels.prayerHeading + '</h2>'),
          intro.indexOf(verse.text),
          intro.indexOf(verse.translation),
          intro.indexOf(verse.source),
          intro.indexOf(prayer),
        ];
        expect(positions.every(index => index >= 0)).toBe(true);
        expect(positions).toEqual([...positions].sort((a, b) => a - b));
        expect(html).toContain('href="#salam"');
        expect(html).not.toContain('href="#doa"');
      }
    }
  });

  it('tidak membuat section kosong dan mendukung hanya salah satu konten pembuka', async () => {
    for (const theme of themeCatalog) {
      const onlyPrayer = await markup(theme.id, {
        ...content, welcome: undefined, prayer: undefined,
      }, false);
      expect(firstSection(onlyPrayer).id).toBe('salam');
      expect(onlyPrayer).toContain('<h2>' + labels.prayerHeading + '</h2>');
      expect(onlyPrayer).not.toContain('<h2>' + labels.welcomeHeading + '</h2>');
      expect(onlyPrayer).not.toContain('id="doa"');

      const onlyWelcome = await markup(theme.id, {
        ...content, prayer: undefined, verse: undefined,
      }, false);
      expect(firstSection(onlyWelcome).id).toBe('salam');
      expect(onlyWelcome).not.toContain('<h2>' + labels.prayerHeading + '</h2>');

      const noIntro = await markup(theme.id, {
        ...content, welcome: undefined, prayer: undefined, verse: undefined,
      }, false);
      expect(firstSection(noIntro).id).not.toBe('salam');
      expect(noIntro).not.toContain('id="salam"');
      expect(noIntro).not.toContain('href="#salam"');
      expect(noIntro).not.toContain('id="doa"');
    }
  });
});
