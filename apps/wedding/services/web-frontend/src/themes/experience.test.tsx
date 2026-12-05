import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { getTheme, renderTheme, themeCatalog } from './index';
import { draftContent, themeContent, type ThemeContent } from './contract';
import { themeLabels } from './presentation';
import { DEMO_COVER_MEDIA_ID } from './demo-photo-ids';
import { motionRules as botanicalMotion } from './botanical/motion';
import { motionRules as nocturneMotion } from './nocturne/motion';
import { motionRules as velvetMotion } from './velvet-rose/motion';
import { motionRules as jawaMotion } from './puspa-jawa/motion';
import { motionRules as ivoryMotion } from './ivory-studio/motion';
import { motionRules as azuraMotion } from './azura/motion';
import { motionRules as postmarkMotion } from './postmark/motion';
import { motionRules as minangkalaMotion } from './minangkala/motion';
import { motionRules as singgasanaMotion } from './singgasana-minang/motion';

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
const effects = [botanicalMotion, nocturneMotion, velvetMotion, jawaMotion, ivoryMotion, azuraMotion, postmarkMotion, minangkalaMotion, singgasanaMotion];

describe('independent theme experiences', () => {
  it('renders the same music control for every open DEMO and LIVE, only with a track', async () => {
    for (const theme of themeCatalog) {
      for (const slug of ['', 'undangan-live']) {
        const props = { content, labels, slug, guestName: 'Tamu', children: null };
        const musicSrc = '/api/music/test-track';
        const open = renderToStaticMarkup(await renderTheme(theme.id, { ...props, musicSrc, initiallyOpen: true }));
        expect(open.match(/class="invitation-music"/g)).toHaveLength(1);
        expect(open).toContain('aria-label="' + labels.musicPlay + '"');
        expect(open).toContain('data-enabled="false"');
        expect(open).toContain('data-playing="false"');
        expect(open).toContain('class="invitation-music-icon"');
        const closed = renderToStaticMarkup(await renderTheme(theme.id, { ...props, musicSrc, initiallyOpen: false }));
        const silent = renderToStaticMarkup(await renderTheme(theme.id, { ...props, initiallyOpen: true }));
        expect(closed).not.toContain('class="invitation-music"');
        expect(silent).not.toContain('class="invitation-music"');
      }
    }
  });

  it('menerima label tambahan khusus tema dari database tanpa menambah field global', () => {
    const result = themeLabels.safeParse({ ...labels, uniqueThemeCaption: 'TEKS_DARI_DB' });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.uniqueThemeCaption).toBe('TEKS_DARI_DB');
  });

  it('memisahkan animasi unik di folder masing-masing tema', () => {
    const names = effects.flatMap(entries => entries.map(entry => entry.name));
    expect(effects).toHaveLength(themeCatalog.length - 1);
    for (const entries of effects) {
      const count = entries === botanicalMotion ? 11 : 10;
      expect(entries).toHaveLength(count);
      expect(new Set(entries.map(entry => entry.name)).size).toBe(count);
      for (const entry of entries) expect(entry.selector.length).toBeGreaterThan(0);
    }
    expect(new Set(names).size).toBe(names.length);
  });

  it('merender semua tema dengan isi dan label yang disediakan, tanpa teks bawaan tema', async () => {
    const markup = await Promise.all(themeCatalog.map(async theme => {
      expect(getTheme(theme.id)).toBeDefined();
      const rendered = await renderTheme(theme.id, {
        content, labels, slug: 'example', guestName: 'Tamu', initiallyOpen: true, children: <div>RSVP</div>,
      });
      const html = renderToStaticMarkup(rendered);
      for (const token of [content.bride, content.groom, labels.eventsHeading, labels.coverEyebrow, 'RSVP', 'Pendopo']) {
        expect(html).toContain(token);
      }
      expect(html).toContain('class="experience-nav"');
      expect(html).not.toContain(labels.heroTagline);
      expect(html).not.toContain(labels.presenceEyebrow);
      expect(html).not.toContain(labels.welcomeEyebrow);
      expect(html).not.toContain(labels.prayerFallback);
      expect(html).not.toContain(labels.thanksMessage);
      expect(html).not.toContain('experience-tagline');
      expect(html).not.toContain('<figcaption');
      expect(html).not.toContain('Kehadiran Anda Berarti');
      expect(html).not.toContain('Acara Pernikahan');
      expect(html).not.toContain('Buka Undangan');
      return html;
    }));
    expect(new Set(markup).size).toBe(themeCatalog.length);
  });

  it('memisahkan nama ibu ke baris baru setelah nama bapak pada seluruh tema demo dan LIVE', async () => {
    const familyLabels = { ...labels, brideLabel: 'Anak', groomLabel: 'Anak', childOf: 'dari', fatherTitle: 'Bapak', motherTitle: 'Ibu' };
    const values: ThemeContent = {
      ...content, family: { ...content.family, brideFather: 'Bapak Hendra', brideMother: 'Ibu Ratna', groomFather: 'Pak Ahmad', groomMother: 'Ibu Siti' },
    };
    for (const theme of themeCatalog) {
      for (const demo of [true, false]) {
        const html = renderToStaticMarkup(await renderTheme(theme.id, {
          content: values, labels: { ...familyLabels, groomLabel: 'Putra' }, guestName: 'Tamu',
          slug: demo ? '' : 'undangan-live', initiallyOpen: true, children: null,
          ...(demo ? { demoMedia: {} } : {}),
        }));
        expect(html).toContain('Anak pertama dari Bapak Hendra<br/>&amp; Ibu Ratna</p>');
        expect(html).toContain('Putra kedua dari Bapak Ahmad<br/>&amp; Ibu Siti</p>');
      }
    }
  });

  it('tidak menampilkan pemisah atau baris kosong bila hanya satu orang tua tersedia', async () => {
    const values: ThemeContent = { ...content, family: { ...content.family, brideFather: '', groomMother: '' } };
    const html = renderToStaticMarkup(await renderTheme('botanical', {
      content: values, labels: { ...labels, brideLabel: 'Anak', groomLabel: 'Putra', childOf: 'dari', fatherTitle: 'Bapak', motherTitle: 'Ibu' },
      guestName: 'Tamu', slug: 'undangan', initiallyOpen: true, children: null,
    }));
    expect(html).toContain('Anak pertama dari Ibu Ratna</p>');
    expect(html).toContain('Putra kedua dari Bapak Ahmad</p>');
  });

  it('menampilkan sampul tanpa ikon utama pada demo dan LIVE di semua tema', async () => {
    for (const theme of themeCatalog) {
      for (const demo of [true, false]) {
        const html = renderToStaticMarkup(await renderTheme(theme.id, {
          content, labels, guestName: 'Tamu', slug: demo ? '' : 'undangan-live',
          initiallyOpen: false, children: null,
        }));
        const header = html.match(/<header class="invitation-hero">[\s\S]*?<\/header>/)?.[0];
        expect(header).toBeDefined();
        expect(header).not.toMatch(/class="(?:gardenSeal|monogram|waxSeal|gunungan)"/);
        expect(header).toContain(labels.coverEyebrow);
        expect(header).toContain(labels.openingButton);
        if (theme.id === 'botanical') {
          expect(header).toContain('class="theme-atmosphere"');
          expect(header).toContain('garden-corner');
        } else if (theme.id === 'singgasana-minang') {
          expect(header).toContain('class="royal-atmosphere" data-chapter="cover" aria-hidden="true"');
          expect(header).not.toContain('royal-object--crown');
        } else if (theme.id === 'surat-cinta-klasik') {
          expect(header).toContain('class="classic-atmosphere" data-chapter="cover" aria-hidden="true"');
        } else {
          expect(header).toContain('class="theme-microfield"');
          expect(header).toContain('class="theme-atmosphere"');
        }
      }
    }
  });

  it('menggunakan susunan section yang sama untuk demo dan LIVE ketika nilainya identik', async () => {
    const photoId = '00000000-0000-4000-8000-000000000099';
    const contentVariants: ThemeContent[] = [
      {
        ...content, story: '', gift: { bank: '', account: '', holder: '' },
        media: [], welcome: undefined, prayer: undefined,
      },
      {
        ...content, welcome: 'Sambutan dari pelanggan', prayer: 'Doa dari pelanggan',
        media: [{ id: photoId, kind: 'PHOTO' }],
      },
    ];
    const sections = (markup: string) => [...markup.matchAll(/<(?:section|footer)\b[^>]*class="invitation-section[^"]*"[^>]*>/g)]
      .map(([tag]) => tag);

    for (const theme of themeCatalog) {
      for (const values of contentVariants) {
        const demo = renderToStaticMarkup(await renderTheme(theme.id, {
          content: values, labels, guestName: 'Tamu', slug: '', initiallyOpen: true,
          demoMedia: { [photoId]: '/storefront/wedding-flowers.webp' }, children: <div>Respons</div>,
        }));
        const live = renderToStaticMarkup(await renderTheme(theme.id, {
          content: values, labels, guestName: 'Tamu', slug: 'undangan-live', initiallyOpen: true,
          children: <div>Respons</div>,
        }));
        expect(sections(demo)).toEqual(sections(live));
        if (theme.id === 'velvet-rose') {
          for (const html of [demo, live]) {
            expect(html.match(/class="velvet-rose-art"/g)).toHaveLength(sections(html).length + 1);
            expect(html).not.toContain('velvet-cake-art');
          }
        }
        const ids = new Set(sections(demo).flatMap(tag => [...tag.matchAll(/id="([^"]+)"/g)].map(match => match[1])));
        const anchors = [...demo.matchAll(/<a\b[^>]*href="#([^"]+)"/g)].map(match => match[1]);
        const liveAnchors = [...live.matchAll(/<a\b[^>]*href="#([^"]+)"/g)].map(match => match[1]);
        expect(anchors).toEqual(liveAnchors);
        expect(anchors).toHaveLength(sections(demo).length - 1);
        expect(new Set(anchors).size).toBe(anchors.length);
        for (const anchor of anchors) expect(ids.has(anchor)).toBe(true);
        if (!values.gift.account) {
          expect(demo).not.toContain('experience-gift');
          expect(live).not.toContain('experience-gift');
        }
      }
    }
  });


  it('menampilkan sambutan dan ayat terstruktur di keenam tema dengan komponen demo/live identik', async () => {
    const withVerse: ThemeContent = {
      ...content,
      welcome: 'Selamat datang di pernikahan kami.',
      prayer: undefined,
      verse: {
        text: 'وَجَعَلَ بَيْنَكُمْ مَوَدَّةً وَرَحْمَةً',
        translation: 'Allah menumbuhkan kasih sayang di antara pasangan.',
        source: 'QS. Ar-Rum (30): 21',
      },
    };
    for (const theme of themeCatalog) {
      const rendered = [];
      for (const demo of [true, false]) {
        const html = renderToStaticMarkup(await renderTheme(theme.id, {
          content: withVerse, labels, guestName: 'Tamu',
          slug: demo ? '' : 'undangan-live', initiallyOpen: true, children: null,
        }));
        expect(html).toContain('Selamat datang di pernikahan kami.');
        expect(html).toContain('class="experience-verse"');
        expect(html).toContain('class="experience-verse-original" dir="rtl" lang="ar"');
        expect(html).toContain('Allah menumbuhkan kasih sayang di antara pasangan.');
        expect(html).toContain('QS. Ar-Rum (30): 21');
        rendered.push(html);
      }
      expect(rendered[0]).toBe(rendered[1]);

      const withoutOptional: ThemeContent = { ...content, welcome: undefined, prayer: undefined, verse: undefined };
      const html = renderToStaticMarkup(await renderTheme(theme.id, {
        content: withoutOptional, labels, guestName: 'Tamu', slug: 'undangan-live',
        initiallyOpen: true, children: null,
      }));
      expect(html).not.toContain('experience-verse');
      expect(html).not.toContain('id="salam"');
      expect(html).not.toContain('id="doa"');
    }
  });

  it('menolak kutipan tidak lengkap saat publish tetapi memperbolehkan draft serta tanpa kutipan', () => {
    const partial = { ...content, verse: { text: 'Ayat', translation: '', source: '' } };
    expect(draftContent.safeParse(partial).success).toBe(true);
    expect(themeContent.safeParse(partial).success).toBe(false);
    expect(themeContent.safeParse({ ...content, verse: undefined }).success).toBe(true);
  });

  it('menjaga standar navbar bawah, tanpa slogan dan caption foto untuk tema baru', () => {
    for (const theme of themeCatalog) {
      const source = readFileSync(new URL('./' + theme.id + '/index.tsx', import.meta.url), 'utf8');
      expect(source).toContain('navigation={<ChapterNav');
      expect(source).not.toMatch(/labels\.(heroTagline|heroDetail|presenceEyebrow)/);
      expect(source).not.toContain('experience-tagline');
    }
    const parts = readFileSync(new URL('./experience-parts.tsx', import.meta.url), 'utf8');
    expect(parts).not.toContain('<figcaption');
    expect(parts).not.toContain('padStart(2');
    expect(parts).not.toContain('labels.galleryEyebrow');
  });

  it('memeriksa detail interaktif pada tema yang memakai theme-microfield', async () => {
    const names = new Set<string>();
    const microfieldThemes = themeCatalog.filter(theme => !['botanical', 'singgasana-minang', 'surat-cinta-klasik'].includes(theme.id));
    for (const theme of microfieldThemes) {
      const source = readFileSync(new URL('./' + theme.id + '/index.tsx', import.meta.url), 'utf8');
      const css = readFileSync(new URL('./' + theme.id + '/micro-interactions.css', import.meta.url), 'utf8');
      const ambienceCss = readFileSync(new URL('./' + theme.id + '/ambient-scene.css', import.meta.url), 'utf8');
      const ambienceSource = readFileSync(new URL('./' + theme.id + '/ambient-scene.tsx', import.meta.url), 'utf8');
      expect(source).toContain("import './micro-interactions.css'");
      expect(source).toContain("import './ambient-scene.css'");
      expect(source).toContain("from './ambient-scene'");
      expect(source).toContain('ambience={<');
      expect(source).toContain('chapter="penutup"');
      expect(ambienceSource).toContain('chapter?: string');
      expect(ambienceSource).toContain('length: 16');
      expect(ambienceSource).toContain('theme-atmosphere--section');
      expect(ambienceCss).toContain('data-chapter');
      expect(ambienceCss).toContain('@container invitation-panel (max-width:48rem)');
      expect(ambienceCss).toContain('@media (prefers-reduced-motion:reduce)');
      expect(ambienceSource).toContain('aria-hidden="true"');
      expect(ambienceCss).toContain('.invitation.' + theme.id + ' .theme-atmosphere');
      expect(ambienceCss).toContain('animation:');
      expect(ambienceCss).toContain('infinite');
      expect(ambienceCss).toContain('@media (prefers-reduced-motion:reduce)');
      expect(ambienceCss).toContain('pointer-events:none');
      expect((ambienceCss.match(/@keyframes /g) ?? []).length).toBeGreaterThanOrEqual(7);
      expect(source).toContain('className="theme-microfield" aria-hidden="true"');
      expect(css).toContain('.invitation.' + theme.id + ' .theme-microfield');
      expect(css).toContain('@media (prefers-reduced-motion:reduce)');
      expect(css).toContain('@media (hover:hover) and (pointer:fine)');
      expect(css.match(/@keyframes /g)?.length).toBeGreaterThanOrEqual(7);
      const drift = css.match(/@keyframes ([A-Za-z]+)Drift/);
      expect(drift).not.toBeNull();
      if (drift) names.add(drift[1]);

      const html = renderToStaticMarkup(await renderTheme(theme.id, {
        content, labels, slug: 'example', guestName: 'Tamu', initiallyOpen: true, children: <div>RSVP</div>,
      }));
      expect(html.split('<i></i>').length - 1).toBe(18);
      expect(html).toContain('class="theme-microfield" aria-hidden="true"');
      expect(html).toContain('class="theme-atmosphere" aria-hidden="true"');
      const sectionCount = [...html.matchAll(/<(?:section|footer) +class="invitation-section[^"]*"[^>]*>/g)].length;
      expect(sectionCount).toBeGreaterThanOrEqual(4);
      expect(html.split('class="theme-atmosphere theme-atmosphere--section"').length - 1)
        .toBe(sectionCount);
      expect(html).toContain('data-chapter="penutup"');
      expect((html.match(/class="theme-atmosphere-item theme-atmosphere-item--/g) ?? []).length)
        .toBeGreaterThanOrEqual(30);
      expect(html).not.toContain('heroTagline');
    }
    expect(names.size).toBe(microfieldThemes.length);
  });

  it('menampilkan video berukuran khusus tanpa memengaruhi kartu foto pada demo maupun LIVE', async () => {
    const photoId = '00000000-0000-4000-8000-000000000098';
    const videoId = '00000000-0000-4000-8000-000000000097';
    const mediaContent: ThemeContent = {
      ...content,
      media: [{ id: photoId, kind: 'PHOTO' }, { id: videoId, kind: 'VIDEO' }],
    };

    for (const theme of themeCatalog) {
      for (const isDemo of [true, false]) {
        const markup = renderToStaticMarkup(await renderTheme(theme.id, {
          content: mediaContent,
          labels,
          guestName: 'Tamu',
          slug: isDemo ? '' : 'undangan-live',
          initiallyOpen: true,
          ...(isDemo ? { demoMedia: { [photoId]: '/demo-photo.webp', [videoId]: '/demo-video.mp4' } } : {}),
          children: <div>RSVP</div>,
        }));
        expect(markup).toContain('class="experience-gallery-video"');
        expect(markup).toContain('class="gallery-photo-trigger" aria-haspopup="dialog"');
        expect(markup).not.toContain('gallery-photo-expand');
        expect(markup).toContain('class="gallery-lightbox" aria-label="' + labels.galleryHeading + '"');
        expect(markup.match(/class="gallery-photo-trigger"/g)).toHaveLength(1);
        expect((markup.match(/class="experience-gallery-video"/g) ?? [])).toHaveLength(1);
        expect(markup).toContain('controls=""');
        expect(markup).toMatch(/playsinline(?:="")?/i);
        expect(markup).toMatch(/muted(?:="")?/i);
        expect(markup).not.toMatch(/autoplay(?:="")?/i);
        expect(markup).toContain('preload="metadata"');
        expect(markup).toContain(isDemo ? '/demo-video.mp4' : '/api/media/undangan-live/' + videoId);
        expect(markup).toContain(isDemo ? '/demo-photo.webp' : '/api/media/undangan-live/' + photoId);
        expect(markup).toContain('aria-label="' + labels.videoAlt + ' 2"');
      }
    }
  });


  it('merender timeline Kisah Kami dari konten pelanggan untuk semua tema, demo dan LIVE', async () => {
    const values: ThemeContent = {
      ...content,
      story: 'Pertama Bertemu\nKami berkenalan lewat teman.\n\nLamaran\nKeluarga kami berkumpul.\n\nCerita singkat tanpa judul',
    };
    for (const theme of themeCatalog) {
      for (const demo of [true, false]) {
        const html = renderToStaticMarkup(await renderTheme(theme.id, {
          content: values, labels, guestName: 'Tamu', slug: demo ? '' : 'undangan-live',
          initiallyOpen: true, children: <div>RSVP</div>,
        }));
        expect(html).toContain('class="experience-story-card"');
        expect(html).toContain('class="experience-story"');
        expect((html.match(/class="experience-story-item"/g) ?? [])).toHaveLength(3);
        expect((html.match(/class="experience-story-dot" aria-hidden="true"/g) ?? [])).toHaveLength(3);
        expect(html).toContain('<h3 class="experience-story-moment">Pertama Bertemu</h3>');
        expect(html).toContain('Kami berkenalan lewat teman.');
        expect(html).toContain('<h3 class="experience-story-moment">Lamaran</h3>');
        expect(html).toContain('Keluarga kami berkumpul.');
        expect(html).toContain('Cerita singkat tanpa judul');
        expect(html).not.toContain('Kisah 1');
        expect(html).not.toContain('Kisah 2');
      }
    }
  });

  it('tidak mengarang timeline bila cerita hanya teks kosong', async () => {
    const html = renderToStaticMarkup(await renderTheme('botanical', {
      content: { ...content, story: '' }, labels, slug: 'undangan', guestName: 'Tamu',
      initiallyOpen: true, children: null,
    }));
    expect(html).not.toContain('experience-story-card');
    expect(html).not.toContain('id="kisah"');
  });

  it('menolak renderer yang tidak terdaftar', async () => {
    await expect(renderTheme('invalid-theme', { content, labels, slug: 'x', guestName: 'x', children: null })).rejects.toThrow();
  });
});

describe('cover photo selection for all themes', () => {
  it('uses a dedicated DEMO photo and a customer gallery photo for LIVE', async () => {
    const bridePhoto = '00000000-0000-4000-8000-000000000001';
    const video = '00000000-0000-4000-8000-000000000002';
    const galleryPhoto = '00000000-0000-4000-8000-000000000003';
    const values: ThemeContent = {
      ...content, bridePhoto,
      media: [{ id: bridePhoto, kind: 'PHOTO' }, { id: video, kind: 'VIDEO' }, { id: galleryPhoto, kind: 'PHOTO' }],
    };
    for (const theme of themeCatalog) {
      const props = { content: values, labels, guestName: 'Tamu', children: null };
      const demo = renderToStaticMarkup(await renderTheme(theme.id, {
        ...props, slug: '', demoMedia: { [DEMO_COVER_MEDIA_ID]: '/demo-cover.webp' },
      }));
      const live = renderToStaticMarkup(await renderTheme(theme.id, { ...props, slug: 'undangan-live' }));
      const explicit = renderToStaticMarkup(await renderTheme(theme.id, {
        ...props, slug: 'undangan-live', content: { ...values, coverPhoto: bridePhoto },
      }));
      expect(explicit.slice(0, explicit.indexOf('</header>'))).toContain('/api/media/undangan-live/' + bridePhoto);
      const noPhoto = renderToStaticMarkup(await renderTheme(theme.id, {
        ...props, slug: 'undangan-live', content: { ...values, media: values.media.slice(0, 2) },
      }));
      const hero = (html: string) => html.slice(0, html.indexOf('</header>'));
      expect(hero(demo)).toContain('src="/demo-cover.webp"');
      expect(hero(explicit)).toContain('src="/api/media/undangan-live/' + bridePhoto + '"');
      expect(hero(explicit)).not.toContain('background-image:');
      expect(hero(live)).toContain('/api/media/undangan-live/' + galleryPhoto);
      expect(hero(live)).not.toContain('/api/media/undangan-live/' + bridePhoto);
      expect(hero(live)).not.toContain('/api/media/undangan-live/' + video);
      expect(hero(noPhoto)).not.toContain('invitation-hero-demo-photo');
    }
  });
});

describe('Google Maps links across themes', () => {
  it('renders an independent location link for each populated event in demo and LIVE', async () => {
    const mapsUrl = 'https://www.google.com/maps/search/?api=1&query=Bogor';
    const secondUrl = 'https://maps.app.goo.gl/example';
    for (const theme of themeCatalog) {
      for (const demo of [true, false]) {
        const props = { labels, slug: demo ? '' : 'undangan-live', guestName: 'Tamu', children: null,
          ...(demo ? { demoMedia: {} } : {}) };
        const html = renderToStaticMarkup(await renderTheme(theme.id, { ...props, content: {
          ...content, events: [{ ...content.events[0], mapsUrl }, { ...content.events[0], title: 'Resepsi', mapsUrl: secondUrl }],
        } }));
        expect(html.match(/class="experience-map-link"/g)).toHaveLength(2);
        expect(html).toContain('href="https://www.google.com/maps/search/?api=1&amp;query=Bogor"');
        expect(html).toContain('href="' + secondUrl + '"');
        expect(html).toContain('rel="noopener noreferrer"');
        expect(html).toContain(labels.mapsButton);
        const legacy = renderToStaticMarkup(await renderTheme(theme.id, { ...props, content }));
        expect(legacy).not.toContain('class="experience-map-link"');
      }
    }
  });
});
