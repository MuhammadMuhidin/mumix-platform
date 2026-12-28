export const site = {
  id: 'order',
  baseUrl: 'https://resto.mumix.biz.id',
  name: 'Mumix Resto',
  title: 'Mumix Resto — Aplikasi Menu QR Meja dan Kasir Resto',
  description:
    'Aplikasi resto untuk menu digital QR meja, pemesanan pelanggan, kasir, pembayaran, dan laporan penjualan usaha kuliner.',
  themeColor: '#14654c',
  backgroundColor: '#e7f4ed',
  ogImage: '/og/order.png',
};

export const pages = {
  '/': {
    title: 'Aplikasi Menu QR Meja dan Kasir Resto',
    description:
      'Permudah pengunjung memilih menu lewat QR meja, kasir memproses pesanan dan pembayaran, lalu pemilik memantau penjualan dalam satu aplikasi resto.',
  },
  '/paket': {
    title: 'Paket dan Harga Langganan Resto',
    description:
      'Bandingkan paket bulanan, semester, dan tahunan Mumix Resto untuk satu outlet dengan menu QR, kasir, struk, dan laporan penjualan.',
  },
  '/faq': {
    title: 'Pertanyaan Umum Aplikasi Resto',
    description:
      'Jawaban tentang QR meja, menu digital, pembayaran di kasir, printer thermal, laporan, dan masa aktif langganan Mumix Resto.',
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
