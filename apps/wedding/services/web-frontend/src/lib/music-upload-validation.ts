const maxMusicBytes = 5 * 1024 * 1024;

export function musicFileError(size: number): string | undefined {
  if (size <= 0) return 'Pilih berkas MP3 yang tidak kosong.';
  if (size > maxMusicBytes) return 'Ukuran MP3 melebihi 5 MiB. Pilih berkas yang lebih kecil.';
  return undefined;
}
