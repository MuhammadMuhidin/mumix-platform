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

export const draftContent = z.strictObject({
  bride: shortText,
  groom: shortText,
  events: z.array(event).min(1).max(2),
  story: z.string().trim().max(3000),
  gift: z.strictObject({ bank: shortText, account: shortText, holder: shortText }),
  media: z.array(mediaReference).max(11),
});

export const themeContent = draftContent.superRefine((value, context) => {
  if (!value.bride || !value.groom) {
    context.addIssue({ code: 'custom', message: 'Isi nama kedua mempelai.' });
  }
  for (const [index, item] of value.events.entries()) {
    if (!item.title || !item.date || !item.time || !item.venue || !item.address) {
      context.addIssue({ code: 'custom', message: `Lengkapi detail acara ${index + 1}.` });
    }
  }
  const giftFields = Object.values(value.gift);
  if (giftFields.some(Boolean) && !giftFields.every(Boolean)) {
    context.addIssue({ code: 'custom', message: 'Lengkapi seluruh detail rekening hadiah.' });
  }
});

export type ThemeContent = z.infer<typeof themeContent>;

export const blankEvent: ThemeContent['events'][number] = { title: '', date: '', time: '', venue: '', address: '' };
