import { expect, it } from 'vitest';
import { buildInvitationShare } from './invitation-share';

it('requires a visible recipient name', () => {
  expect(buildInvitationShare('https://example.test', 'rika-dimas', 'Rika & Dimas', ' \n\t ')).toBeNull();
  expect(buildInvitationShare('https://example.test', 'rika-dimas', 'Rika & Dimas', '\u200b')).toBeNull();
});

it('encodes personal invitations and WhatsApp messages without altering the slug', () => {
  const result = buildInvitationShare('https://example.test', 'rika-dimas', 'Rika & Dimas', '  Kak Nara & keluarga + #  ');
  expect(result).not.toBeNull();
  const url = new URL(result?.href ?? '');
  expect(url.origin).toBe('https://wa.me');
  expect(url.pathname).toBe('/');
  const invitation = new URL('https://example.test/rika-dimas');
  invitation.searchParams.set('to', 'Kak Nara & keluarga + #');
  expect(url.searchParams.get('text')).toBe(result?.message);
  expect(result?.message).toContain(invitation.toString());
  expect(result?.message).toContain('Yth. Kak Nara & keluarga + #,');
});

it('uses the same name limit as the public invitation', () => {
  const result = buildInvitationShare('https://example.test', 'rika-dimas', 'Rika & Dimas', 'x'.repeat(70));
  expect(result?.message).toContain('Yth. ' + 'x'.repeat(60) + ',');
});
