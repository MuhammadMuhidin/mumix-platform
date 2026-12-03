import { describe, expect, it } from 'vitest';
import { getTheme, themeCatalog } from './index';
import { blankEvent, draftContent, themeContent } from './contract';

const draft = {
  bride: 'Rika', groom: 'Dimas',
  family: { brideFather: '', brideMother: '', brideChildOrder: '', groomFather: '', groomMother: '', groomChildOrder: '' },
  events: [blankEvent],
  story: '',
  gift: { bank: '', account: '', holder: '' },
  media: [],
};

describe('code-locked themes', () => {
  it('uses the same contract for every code-locked theme ID and rejects unknown IDs', () => {
    expect(themeCatalog.map(({ id }) => id)).toEqual([
      'botanical', 'nocturne', 'velvet-rose', 'puspa-jawa', 'ivory-studio', 'azura', 'postmark', 'minangkala', 'singgasana-minang', 'surat-cinta-klasik',
    ]);
    for (const { id } of themeCatalog) expect(getTheme(id)?.schema).toBe(themeContent);
    expect(getTheme('retired')).toBeUndefined();
    expect(getTheme('constructor')).toBeUndefined();
  });

  it('supports a dedicated cover reference without changing old invitations', () => {
    const coverPhoto = '00000000-0000-4000-8000-000000000001';
    expect(draftContent.parse({ ...draft, coverPhoto, media: [{ id: coverPhoto, kind: 'PHOTO' }] }).coverPhoto).toBe(coverPhoto);
    expect(draftContent.parse(draft).coverPhoto).toBeUndefined();
    expect(draftContent.safeParse({ ...draft, coverPhoto: 'invalid' }).success).toBe(false);
  });

  it('accepts 13 photos and one video, enforcing ten gallery slots and separate quotas', () => {
    const photos = Array.from({ length: 14 }, (_, index) => ({
      id: `00000000-0000-4000-8000-${String(index + 100).padStart(12, '0')}`, kind: 'PHOTO' as const,
    }));
    const video = { id: '00000000-0000-4000-8000-000000000200', kind: 'VIDEO' as const };
    const secondVideo = { id: '00000000-0000-4000-8000-000000000201', kind: 'VIDEO' as const };
    const roles = { coverPhoto: photos[0]?.id, groomPhoto: photos[1]?.id, bridePhoto: photos[2]?.id };
    expect(draftContent.safeParse({ ...draft, ...roles, media: [...photos.slice(0, 13), video] }).success).toBe(true);
    expect(draftContent.safeParse({ ...draft, ...roles, media: photos }).success).toBe(false);
    expect(draftContent.safeParse({ ...draft, ...roles, media: [...photos.slice(0, 12), video, secondVideo] }).success).toBe(false);
    expect(draftContent.safeParse({ ...draft, media: photos.slice(0, 11) }).success).toBe(false);
    expect(draftContent.safeParse({ ...draft, media: photos.slice(0, 10) }).success).toBe(true);
  });

  it('accepts only Google Maps HTTPS links, while allowing empty and legacy fields', () => {
    for (const mapsUrl of ['', 'https://maps.app.goo.gl/example', 'https://www.google.com/maps/search/?api=1&query=Bogor', 'https://goo.gl/maps/example']) {
      expect(draftContent.safeParse({ ...draft, events: [{ ...blankEvent, mapsUrl }] }).success).toBe(true);
    }
    for (const mapsUrl of ['javascript:alert(1)', 'http://maps.google.com/', 'https://google.com.evil.test/maps', 'https://www.google.com/url?q=https://evil.test', 'https://evil.test@maps.google.com/']) {
      expect(draftContent.safeParse({ ...draft, events: [{ ...blankEvent, mapsUrl }] }).success).toBe(false);
    }
  });

  it('omits a blank optional second event but requires completeness if provided', () => {
    const first = { title: 'Akad', date: '2027-04-10', time: '10:00', venue: 'Pendopo', address: 'Jalan Melati' };
    const complete = {
      ...draft,
      family: { ...draft.family, brideFather: 'A', brideMother: 'B', groomFather: 'C', groomMother: 'D' },
      events: [first],
    };
    const whitespace = { title: '  ', date: ' ', time: ' ', venue: ' ', address: '\t ', mapsUrl: ' ' };
    for (const second of [blankEvent, whitespace]) {
      expect(draftContent.parse({ ...complete, events: [first, second] }).events).toEqual([first]);
      expect(themeContent.parse({ ...complete, events: [first, second] }).events).toEqual([first]);
    }
    const partial = { ...blankEvent, title: 'Resepsi' };
    expect(draftContent.parse({ ...complete, events: [first, partial] }).events).toHaveLength(2);
    const result = themeContent.safeParse({ ...complete, events: [first, partial] });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues.map(issue => issue.message)).toContain('Lengkapi detail acara 2.');
    expect(themeContent.parse({ ...complete, events: [first, { ...first, title: 'Resepsi' }] }).events).toHaveLength(2);
    expect(themeContent.safeParse({ ...complete, events: [blankEvent] }).success).toBe(false);
  });

  it('accepts a partial draft but requires the event details before publication', () => {
    expect(draftContent.safeParse(draft).success).toBe(true);
    expect(themeContent.safeParse(draft).success).toBe(false);
    expect(themeContent.safeParse({
      ...draft,
      family: { brideFather: 'Bapak Rika', brideMother: 'Ibu Rika', brideChildOrder: 'pertama', groomFather: 'Bapak Dimas', groomMother: 'Ibu Dimas', groomChildOrder: 'kedua' },
      events: [{ title: 'Akad', date: '2027-04-10', time: '10:00', venue: 'Pendopo', address: 'Jalan Melati' }],
    }).success).toBe(true);
  });
});
