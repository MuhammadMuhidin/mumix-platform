import { invitationLimits as limits } from './invitation-limits';

// Storefront-wide benefits, independent of theme metadata and art direction.
export const collectionFeatures = [
  'Profil mempelai', 'Foto sampul', 'Nama tamu personal',
  'Akad & resepsi', 'Google Maps', 'Hitung mundur',
  'Galeri foto', 'Video pernikahan', 'Kisah cinta',
  'Ayat & doa', 'RSVP tamu', 'Ucapan tamu',
  'Hadiah digital', 'Dashboard pribadi', 'Desain responsif',
] as const;

export const collectionSpecifications = [
  ['Foto', `Maksimal ${limits.photos} foto: 1 sampul, 2 potret mempelai dan hingga ${limits.galleryPhotos} foto galeri. JPG, PNG atau WebP, masing-masing maksimal ${limits.photoMiB} MiB.`],
  ['Video', `Maksimal ${limits.videos} video MP4, ukuran maksimal ${limits.videoMiB} MiB.`],
  ['Acara', `Maksimal ${limits.events} acara dengan jadwal, alamat dan tautan Google Maps opsional.`],
  ['Masa aktif', 'Undangan tetap aktif hingga Admin mengakhiri masa aktif secara manual. Konfirmasi ketentuan masa aktif dengan Admin saat memesan.'],
  ['Pembayaran', 'Harga tampil sebagai informasi awal. Pemesanan dan konfirmasi pembayaran melalui WhatsApp, diverifikasi manual oleh Admin.'],
  ['Edit undangan', 'Konten dan media dapat diubah saat draf maupun aktif. Alamat undangan terkunci setelah diterbitkan; undangan kedaluwarsa tidak dapat diedit.'],
  ['Alamat undangan', 'Satu tautan undangan pribadi per pesanan, dapat dipersonalisasi dengan nama tamu.'],
  ['Dashboard', 'Akun pelanggan diberikan Admin setelah pembayaran dikonfirmasi. Kelola konten, media dan publikasi sendiri.'],
  ['Respons tamu', 'Pantau ringkasan dan detail RSVP serta ucapan tamu melalui dashboard.'],
] as const;
