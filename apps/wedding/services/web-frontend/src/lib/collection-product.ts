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
  archive: 'Unduh arsip Excel',
} as const;

export const collectionFeatures = Object.values(productFeatureLabels);

const feature = productFeatureLabels;
export const productFeatureGroups = [
  {
    icon: 'profile',
    title: 'Personalisasi undangan',
    features: [feature.profile, feature.cover, feature.guest],
    description: 'Tampilkan profil pasangan dan keluarga, foto sampul pilihan, serta bagikan undangan LIVE melalui WhatsApp dengan nama tamu personal.',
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
    features: [feature.dashboard, feature.responsive, feature.archive],
    description: 'Kelola satu atau banyak undangan dalam satu akun. Isi dan review setiap undangan sebelum publikasi, lalu pantau respons tamu melalui dashboard. Unduh arsip kehadiran dan ucapan dalam format Excel setelah masa aktif berakhir. Undangan nyaman dibuka di ponsel maupun desktop.',
  },
] as const;

export const productTerms = {
  editing: 'Konten, foto, video, dan alamat undangan hanya dapat diubah sebelum publikasi. Setelah diterbitkan, seluruh data undangan terkunci.',
  activePeriod: 'Masa aktif undangan 1 bulan sejak diterbitkan (LIVE).',
  price: 'Harga yang tampil sudah all-in untuk seluruh fitur undangan selama masa aktif, tanpa biaya tambahan.',
  payment: 'Pemesanan dan konfirmasi pembayaran melalui WhatsApp, diverifikasi manual oleh Admin.',
  priceShort: 'Harga all-in, tanpa biaya tambahan.',
  paymentShort: 'Pembayaran dikonfirmasi oleh Admin melalui WhatsApp.',
} as const;

export const collectionSpecifications = [
  ['Foto', `Maksimal ${limits.photos} foto: 1 sampul, 2 potret mempelai dan hingga ${limits.galleryPhotos} foto galeri. JPG, PNG atau WebP, masing-masing maksimal ${limits.photoMiB} MiB.`],
  ['Video', `Maksimal ${limits.videos} video MP4, ukuran maksimal ${limits.videoMiB} MiB.`],
  ['Acara', `Maksimal ${limits.events} acara dengan jadwal, alamat dan tautan Google Maps opsional.`],
  ['Masa aktif', productTerms.activePeriod],
  ['Pembayaran', `${productTerms.price} ${productTerms.payment}`],
  ['Edit undangan', productTerms.editing],
  ['Review undangan', 'Pratinjau privat dengan data pelanggan sebelum publikasi mandiri.'],
  ['Alamat undangan', 'Setiap pesanan memiliki satu tautan undangan pribadi dan data yang terpisah. Bagikan undangan LIVE melalui WhatsApp dengan nama tamu personal.'],
  ['Dashboard', 'Akun pelanggan diberikan Admin setelah pembayaran dikonfirmasi. Isi data, review, dan publikasikan sendiri.'],
  ['Respons tamu', 'Pantau ringkasan dan detail RSVP serta ucapan tamu melalui dashboard. Unduh seluruh data kehadiran dan ucapan dalam satu file Excel (.xlsx) melalui Riwayat Pesanan setelah undangan kedaluwarsa.'],
] as const;
