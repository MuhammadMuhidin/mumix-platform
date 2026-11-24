import { z } from 'zod';

const shortText = z.string().trim().max(120);
const event = z.strictObject({
  title: shortText,
  date: z.union([z.iso.date(), z.literal('')]),
  time: z.union([z.iso.time({ precision: -1 }), z.literal('')]),
  venue: shortText,
  address: z.string().trim().max(300),
});

const mediaReference = z.strictObject({ id: z.uuid(), kind: z.enum(['PHOTO', 'VIDEO']) });
const family = z.strictObject({
  brideFather: shortText.default(''),
  brideMother: shortText.default(''),
  brideChildOrder: shortText.default(''),
  groomFather: shortText.default(''),
  groomMother: shortText.default(''),
  groomChildOrder: shortText.default(''),
}).default({ brideFather: '', brideMother: '', brideChildOrder: '', groomFather: '', groomMother: '', groomChildOrder: '' });

export const draftContent = z.strictObject({
  bride: shortText,
  groom: shortText,
  family,
  welcome: z.string().trim().max(1500).optional(),
  prayer: z.string().trim().max(1500).optional(),
  verse: z.strictObject({
    text: z.string().trim().max(1600),
    translation: z.string().trim().max(2000),
    source: z.string().trim().max(150),
  }).optional(),
  groomPhoto: z.uuid().optional(),
  bridePhoto: z.uuid().optional(),
  coverPhoto: z.uuid().optional(),
  events: z.array(event).min(1).max(2),
  story: z.string().trim().max(3000),
  gift: z.strictObject({ bank: shortText, account: shortText, holder: shortText }),
  media: z.array(mediaReference).max(11),
});

export const themeContent = draftContent.superRefine((value, context) => {
  if (!value.bride || !value.groom) {
    context.addIssue({ code: 'custom', message: 'Isi nama kedua mempelai.' });
  }
  if (!value.family.brideFather || !value.family.brideMother || !value.family.groomFather || !value.family.groomMother) {
    context.addIssue({ code: 'custom', message: 'Lengkapi nama orang tua kedua mempelai.' });
  }
  for (const [index, item] of value.events.entries()) {
    if (!item.title || !item.date || !item.time || !item.venue || !item.address) {
      context.addIssue({ code: 'custom', message: `Lengkapi detail acara ${index + 1}.` });
    }
  }
  if (value.verse && Object.values(value.verse).some(Boolean) && !Object.values(value.verse).every(Boolean)) {
    context.addIssue({ code: 'custom', message: 'Lengkapi teks, makna/terjemahan, dan sumber ayat atau kutipan.' });
  }
  const giftFields = Object.values(value.gift);
  if (giftFields.some(Boolean) && !giftFields.every(Boolean)) {
    context.addIssue({ code: 'custom', message: 'Lengkapi seluruh detail rekening hadiah.' });
  }
});

export type ThemeContent = z.infer<typeof themeContent>;

export const blankEvent: ThemeContent['events'][number] = { title: '', date: '', time: '', venue: '', address: '' };
