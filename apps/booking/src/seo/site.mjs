export const site = {
  id: 'booking',
  baseUrl: 'https://booking.mumix.biz.id',
  name: 'Mumix Reservasi',
  title: 'Mumix Reservasi — Aplikasi Booking Lapangan dan Jasa',
  description:
    'Aplikasi reservasi untuk lapangan, studio, dan layanan berbasis jadwal: atur ketersediaan, terima booking, dan kelola pembayaran.',
  themeColor: '#7856b8',
  backgroundColor: '#f0eaf9',
  ogImage: '/og/booking.png',
};

export const pages = {
  '/': {
    title: 'Aplikasi Booking Lapangan dan Reservasi Jasa',
    description:
      'Kelola jadwal layanan, reservasi mandiri pelanggan, pembayaran, check-in, dan laporan usaha dalam satu aplikasi reservasi.',
  },
  '/paket': {
    title: 'Paket dan Harga Langganan Reservasi',
    description:
      'Bandingkan paket bulanan, semester, dan tahunan Mumix Reservasi. Fitur reservasi, pembayaran, check-in, dan laporan tetap lengkap di semua durasi.',
  },
  '/faq': {
    title: 'Pertanyaan Umum Aplikasi Reservasi',
    description:
      'Jawaban tentang akun pelanggan, pembayaran reservasi, layanan terjadwal, check-in, dan masa aktif langganan Mumix Reservasi.',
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
