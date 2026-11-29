import { expect, it } from 'vitest';
import { personalize } from './public-invitation';

it('greets the first named recipient and defaults for absent or blank names', () => {
  expect(personalize(undefined, 'Tamu Undangan')).toBe('Tamu Undangan');
  expect(personalize(' \n\t ', 'Tamu Undangan')).toBe('Tamu Undangan');
  expect(personalize(['  Nara  ', 'Rika'], 'Tamu Undangan')).toBe('Nara');
  expect(personalize('x'.repeat(70), 'Tamu Undangan')).toBe('x'.repeat(60));
});
