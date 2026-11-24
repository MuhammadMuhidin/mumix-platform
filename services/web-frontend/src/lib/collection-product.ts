import { invitationLimits as limits } from './invitation-limits';

// Storefront-wide benefits, independent of theme metadata and art direction.
export const productFeatureLabels = {
  profile: 'Profil mempelai',
  cover: 'Foto sampul',
  guest: 'Nama tamu personal',
  events: 'Akad & resepsi',
  maps: 'Google Maps',
  countdown: 'Hitung mundur',
  gallery: 'Galeri foto',
  video: 'Video pernikahan',
  story: 'Kisah cinta',
  prayer: 'Ayat & doa',
  rsvp: 'RSVP tamu',
  wishes: 'Ucapan tamu',
  gift: 'Hadiah digital',
  dashboard: 'Dashboard pribadi',
  responsive: 'Desain responsif',
} as const;

export const collectionFeatures = Object.values(productFeatureLabels);

const feature = productFeatureLabels;
export const productFeatureGroups = [
  {
    icon: 'profile',
    title: 'Personalisasi undangan',
    features: [feature.profile, feature.cover, feature.guest],
    description: 'Tampilkan profil pasangan dan keluarga, foto sampul pilihan, serta nama tamu pada tautan undangan.',
  },
  {
    icon: 'calendar',
    title: 'Informasi acara',
    features: [feature.events, feature.maps, feature.countdown],
    description: `Maksimal ${limits.events} acara dengan jadwal, alamat, hitung mundur dan tautan lokasi Google Maps opsional.`,
  },
  {
    icon: 'gallery',
    title: 'Foto & video',
    features: [feature.gallery, feature.video],
    description: `Maksimal ${limits.photos} foto termasuk sampul dan kedua potret mempelai (hingga ${limits.galleryPhotos} foto galeri), serta ${limits.videos} video MP4.`,
  },
  {
    icon: 'story',
    title: 'Cerita & sambutan',
    features: [feature.story, feature.prayer],
    description: 'Bagikan perjalanan cinta, sambutan, ayat atau kutipan dan doa sesuai keinginan.',
  },
  {
    icon: 'message',
    title: 'Interaksi tamu',
    features: [feature.rsvp, feature.wishes, feature.gift],
    description: 'Tamu dapat mengonfirmasi kehadiran, mengirim ucapan, dan melihat rekening hadiah jika diisi.',
  },
  {
    icon: 'dashboard',
    title: 'Kelola dengan mudah',
    features: [feature.dashboard, feature.responsive],
    description: 'Kelola isi undangan dan respons tamu melalui dashboard. Undangan nyaman dibuka di ponsel maupun desktop.',
  },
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

export const collectionFaq = [
  ['Apakah semua tema memiliki fitur yang sama?', 'Ya. Perbedaannya terletak pada desain, warna, ornamen, tata letak dan animasi. Bagian opsional tampil jika datanya diisi.'],
  ['Apakah saya bisa mengisi data undangan sendiri?', 'Ya. Setelah pembayaran dikonfirmasi, Admin memberikan akun pelanggan. Isi dan terbitkan undangan melalui dashboard. Konten dapat diperbarui selama undangan masih aktif.'],
  ['Apakah tamu bisa mengirim ucapan dan konfirmasi kehadiran?', 'Ya. Tamu dapat mengisi RSVP dan ucapan, lalu pelanggan dapat melihat respons melalui dashboard pribadi.'],
  ['Apakah saya bisa memasukkan lokasi Google Maps?', 'Ya. Masukkan tautan HTTPS Google Maps pada setiap acara untuk menampilkan tombol menuju lokasi.'],
  ['Bagaimana cara memesan?', 'Pilih tema, masukkan ke keranjang, lalu checkout melalui WhatsApp. Admin mengonfirmasi harga dan pembayaran sebelum membuat akun dan pesanan.'],
] as const;
