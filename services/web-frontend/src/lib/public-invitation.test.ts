import { expect, it } from 'vitest';
import { personalize } from './public-invitation';

it('greets the first named recipient and defaults for absent or blank names', () => {
  expect(personalize(undefined)).toBe('Tamu Undangan');
  expect(personalize(' \n\t ')).toBe('Tamu Undangan');
  expect(personalize(['  Nara  ', 'Rika'])).toBe('Nara');
  expect(personalize('x'.repeat(70))).toBe('x'.repeat(60));
});
