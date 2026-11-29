import { cache } from 'react';
import { call } from './backend';
import { publicInvitation } from './contracts';
import { normalizeGuestName } from './guest-name';

export const readPublicInvitation = cache((slug: string) => call('invitation', `/${slug}`, publicInvitation));

export function personalize(value: string | string[] | undefined, fallback: string) {
  const first = Array.isArray(value) ? value[0] : value;
  // React escapes the greeting and keeps it in a text node.
  const clean = normalizeGuestName(first ?? '');
  return clean || fallback;
}
