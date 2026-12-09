import { expect, it } from 'vitest';
import { musicFileError } from './music-upload-validation';

it('accepts nonempty files up to exactly 5 MiB and rejects larger or empty files', () => {
  expect(musicFileError(0)).toBeDefined();
  expect(musicFileError(1)).toBeUndefined();
  expect(musicFileError(5 * 1024 * 1024)).toBeUndefined();
  expect(musicFileError(5 * 1024 * 1024 + 1)).toMatch(/5 MiB/);
});
