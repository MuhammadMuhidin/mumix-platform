import { z } from 'zod';

export const id = z.uuid();
export const version = z.int().min(1).max(2_147_483_647);
export const formVersion = z.string().regex(/^\d{1,10}$/).transform(Number).pipe(version);
export const role = z.enum(['ADMIN', 'CUSTOMER']);
export const sessionToken = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
export const email = z.string().trim().toLowerCase().max(254).pipe(z.email({ pattern: z.regexes.html5Email }));
export const slugSyntax = z.string().min(3).max(60).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const reserved = new Set([
  'admin', 'login', 'register', 'dashboard', 'cart', 'checkout', 'template', 'collections', 'demo', 'api', 'assets', 'static',
  '_next', 'health', 'expired', '404', '500', 'robots.txt', 'sitemap.xml',
]);
export const slug = slugSyntax.refine((value) => !reserved.has(value), 'Alamat ini dicadangkan.');
const status = z.enum(['ASSIGNED', 'LIVE', 'EXPIRED']);
const date = z.iso.datetime();
export const user = z.strictObject({ id, email, role });
export const customer = z.strictObject({ id, email, role: z.literal('CUSTOMER'), deletedAt: date.nullable(), version });
export const customerRecovery = z.strictObject({
  emailVerified: z.boolean(),
  passwordLabel: z.string(),
  emailChange: z.strictObject({
    email: z.string(),
    label: z.string(), smtpLabel: z.string(),
    status: z.enum(['pending', 'confirmed', 'expired', 'cancelled']),
    smtpStatus: z.enum(['queued', 'processing', 'accepted', 'failed', 'expired']),
  }).nullable(),
  id,
  setupPending: z.boolean(),
  delivery: z.strictObject({
    purpose: z.enum(['setup', 'reset']),
    status: z.enum(['queued', 'processing', 'accepted', 'failed', 'expired', 'completed']),
    smtpStatus: z.enum(['queued', 'processing', 'accepted', 'failed', 'expired']),
    smtpLabel: z.string(),
    updatedAt: date,
    label: z.string(),
  }).nullable(),
});
export const customerMutation = z.strictObject({
  id, email, role: z.literal('CUSTOMER'), active: z.boolean(), version,
});
export const order = z.strictObject({ id, customerId: id, themeId: z.string(), status, version, createdAt: date, updatedAt: date });
export type Order = z.infer<typeof order>;
export const monitoring = z.strictObject({
  customers: z.array(z.strictObject({ id, email, active: z.boolean() })),
  activeOrders: z.array(order),
  expiredOrders: z.array(order).optional(),
  invitationStatuses: z.array(z.strictObject({ orderId: id, status })),
});
const jsonContent = z.record(z.string(), z.json());
const invitationSummary = z.strictObject({ slug: slugSyntax, status, version });
export const adminInvitationMonitor = invitationSummary.extend({ publishedAt: date.nullable(), expiredAt: date.nullable() });
export const invitation = invitationSummary.extend({
  id, orderId: id, musicId: id.nullable().optional(), themeId: z.string(), content: jsonContent,
  publishedAt: date.nullable(), expiredAt: date.nullable(), createdAt: date, updatedAt: date,
});
export const publicInvitation = invitationSummary.extend({
  status: z.literal('LIVE'), musicId: id.nullable().optional(), themeId: z.string(), content: jsonContent, publishedAt: date.nullable(),
});
const wish = z.strictObject({ id, name: z.string(), message: z.string(), createdAt: date });
const rsvp = z.strictObject({ id, name: z.string(), attendance: z.enum(['HADIR', 'TIDAK_HADIR']), guestCount: z.int(), createdAt: date });
export const guestbook = z.strictObject({
  wishes: z.array(wish), attendance: z.strictObject({ attending: z.int(), declined: z.int() }),
});
export const responses = z.strictObject({ wishes: z.array(wish), rsvps: z.array(rsvp) });
export const guestName = z.string().trim().min(1).max(60);
export const wishResult = wish;
export const rsvpResult = rsvp;
export const mediaType = z.enum(['image/jpeg', 'image/png', 'image/webp', 'video/mp4']);
export const asset = z.strictObject({
  id, orderId: id, kind: z.enum(['PHOTO', 'VIDEO']), status: z.enum(['PENDING', 'ATTACHED', 'ORPHANED']),
  replacing: z.boolean().optional(),
  contentType: mediaType, sizeBytes: z.int().positive(),
  variants: z.union([
    z.null(), z.strictObject({ webp: z.string(), openGraph: z.string() }), z.strictObject({ video: z.string() }),
  ]),
});
