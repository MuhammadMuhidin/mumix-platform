import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { getTheme, themeCatalog } from './index';
import type { ThemeContent } from './contract';

const content: ThemeContent = {
  bride: 'Laras', groom: 'Bima',
  family: { brideFather: 'Hendra', brideMother: 'Ratna', brideChildOrder: 'pertama', groomFather: 'Ahmad', groomMother: 'Siti', groomChildOrder: 'kedua' },
  events: [{ title: 'Akad', date: '2027-06-12', time: '11:00', venue: 'Pendopo', address: 'Jakarta' }],
  story: 'Pertemuan\nCerita pertama', gift: { bank: 'Bank', account: '123', holder: 'Laras' },
  media: [],
};
describe('independent theme experiences', () => {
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
});
