export const site = {
  id: 'absen',
  baseUrl: 'https://absen.mumix.biz.id',
  name: 'Mumix Absen',
  title: 'Mumix Absen — Aplikasi Absensi Karyawan QR dan GPS',
  description:
    'Aplikasi absensi karyawan berbasis QR dan GPS untuk jadwal shift, kehadiran, keterlambatan, izin, koreksi, dan rekap kehadiran.',
  themeColor: '#be185d',
  backgroundColor: '#fdf2f8',
  ogImage: '/og/absen.png',
};

export const pages = {
  '/': {
    title: 'Aplikasi Absensi Karyawan QR dan GPS Berbasis Shift',
    description:
      'Kelola jadwal kerja, absensi masuk dan keluar dengan QR serta lokasi, izin, koreksi, dan rekap kehadiran dalam satu aplikasi.',
  },
  '/paket': {
    title: 'Paket dan Harga Langganan Absensi Karyawan',
    description:
      'Bandingkan paket bulanan, semester, dan tahunan Mumix Absen untuk satu lokasi kerja dengan fitur QR, GPS, shift, dan izin.',
  },
  '/faq': {
    title: 'Pertanyaan Umum Aplikasi Absensi Karyawan',
    description:
      'Jawaban tentang QR dan GPS, shift, keterlambatan, izin, koreksi kehadiran, dan masa aktif langganan Mumix Absen.',
  },
};

export const publicPaths = ['/', '/paket', '/faq'];

export function pageMetadata(path) {
  const page = pages[path];
  if (!page) throw new Error(`Halaman publik tidak dikenal: ${path}`);
  const url = new URL(path, site.baseUrl).href;
  return {
    title: page.title,
    description: page.description,
    alternates: { canonical: path },
    openGraph: {
      type: 'website',
      locale: 'id_ID',
      url,
      siteName: site.name,
      title: `${page.title} | ${site.name}`,
      description: page.description,
      images: [{ url: site.ogImage, width: 1200, height: 630, alt: site.name }],
    },
    twitter: {
      card: 'summary_large_image',
      title: `${page.title} | ${site.name}`,
      description: page.description,
      images: [site.ogImage],
    },
    robots: { index: true, follow: true },
  };
}
