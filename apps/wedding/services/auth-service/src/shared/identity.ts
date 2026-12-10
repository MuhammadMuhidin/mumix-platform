import { z } from 'zod';
import { normalizeEmail } from './password-email/recovery.mjs';

export const customerEmailSchema = z.string().transform((value, ctx) => {
  try { return normalizeEmail(value); }
  catch { ctx.addIssue({ code: 'custom', message: 'Invalid email' }); return z.NEVER; }
});
export const emailSchema = z.union([customerEmailSchema, z.string().trim().toLowerCase().max(254).pipe(z.email())]);
export const newPasswordSchema = z.string().min(15).max(128);
