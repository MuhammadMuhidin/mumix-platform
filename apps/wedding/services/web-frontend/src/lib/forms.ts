import { BackendError } from './backend';

export interface FormState {
  error?: string;
  success?: string;
  savedVersion?: number;
  previousVersion?: number;
}

const messages: Record<string, string> = {
  INVALID_PASSWORD_CHANGE: 'Kata sandi saat ini salah atau kata sandi baru tidak valid.',
  INVALID_CREDENTIALS: 'Email atau kata sandi salah.',
  EMAIL_IN_USE: 'Email sudah terdaftar.',
  SLUG_TAKEN: 'Alamat undangan sudah dipakai. Coba alamat lain.',
  INVITATION_LOCKED: 'Undangan LIVE tidak dapat diubah.',
  MEDIA_LOCKED: 'Media undangan LIVE tidak dapat diubah.',
  MEDIA_NOT_READY: 'Tunggu sampai seluruh media selesai diproses, lalu review ulang.',
  REVIEW_CHANGED: 'Media berubah sejak review. Kembali ke editor dan review ulang.',
  SLUG_LOCKED: 'Alamat undangan LIVE sudah dikunci.',
  RESERVED_SLUG: 'Alamat undangan ini dicadangkan.',
  MEDIA_QUOTA_EXCEEDED: 'Kuota media untuk pesanan ini sudah penuh.',
  MEDIA_TOO_LARGE: 'Ukuran berkas melebihi batas.',
  UPLOAD_MISMATCH: 'Isi berkas berbeda dari jenis atau ukuran yang dipilih.',
  INVALID_MEDIA: 'Berkas tidak dapat dibaca.',
  RATE_LIMITED: 'Terlalu banyak percobaan. Coba lagi dalam satu menit.',
  RECOVERY_COOLDOWN: 'Email baru saja diminta. Coba lagi dalam satu menit.',
  INVALID_MUSIC: 'Berkas MP3 ditolak. Pilih berkas lain yang valid.',
  MUSIC_FORMAT: 'Format berkas bukan MP3 yang valid. Pilih atau konversi ulang ke MP3.',
  MUSIC_DURATION: 'Durasi musik melebihi 5 menit.',
  MUSIC_DECODE: 'Audio MP3 rusak atau tidak dapat dibaca. Coba ekspor ulang berkas.',
  MUSIC_ENCODE: 'Server gagal mengonversi audio ke MP3. Ulangi unggahan yang sama.',
  MUSIC_TIMEOUT: 'Pemrosesan musik melebihi batas waktu. Ulangi unggahan yang sama.',
  MUSIC_UPLOAD_BUSY: 'Unggahan musik lain sedang diproses. Coba lagi.',
  MUSIC_UNAVAILABLE: 'Trek sudah tidak tersedia. Pilih trek lain atau Tanpa musik, lalu review ulang.',
  MUSIC_USED_IN_DEMO: 'Ganti atau lepaskan trek dari DEMO tema sebelum mengarsipkannya.',
  THEME_INACTIVE: 'Tema sedang nonaktif dan tidak dapat menerima pesanan baru.',
  THEME_IN_USE: 'Tema tidak bisa dinonaktifkan karena masih memiliki pesanan Draf atau LIVE.',
  THEME_PRICE_CONFLICT: 'Harga tema sudah berubah. Muat ulang halaman sebelum menyimpan.',
  THEME_CONFLICT: 'Status tema sudah berubah. Muat ulang halaman sebelum mencoba lagi.',
};

export function formError(error: unknown): FormState {
  if (error instanceof BackendError) {
    const message = messages[error.code];
    if (message) return { error: message };
    if (error.status === 409) return { error: 'Data telah berubah. Muat ulang halaman sebelum mencoba lagi.' };
    if (error.status === 410) return { error: 'Undangan sudah kedaluwarsa.' };
    if (error.status === 400 || error.status === 422) return { error: 'Periksa kembali data yang dimasukkan.' };
    if (error.status === 401 || error.status === 403) return { error: 'Sesi sudah berakhir atau akses dibatasi. Silakan masuk kembali.' };
  }
  return { error: 'Layanan sedang tidak tersedia. Coba lagi.' };
}
