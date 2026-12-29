export const site = {
  id: 'laundry',
  baseUrl: 'https://laundry.mumix.biz.id',
  name: 'Mumix Laundry',
  title: 'Mumix Laundry — Aplikasi Kasir dan Nota Digital',
  description:
    'Aplikasi kasir laundry untuk usaha kiloan dan satuan: catat pesanan, hitung harga, pantau proses, dan kirim nota digital.',
  themeColor: '#0e7490',
  backgroundColor: '#ecfeff',
  ogImage: '/og/laundry.png',
};

export const pages = {
  '/': {
    title: 'Aplikasi Kasir Laundry untuk Usaha Kiloan dan Satuan',
    description:
      'Kelola penerimaan cucian, tarif kiloan atau satuan, status pengerjaan, pembayaran, dan nota digital pelanggan dalam satu aplikasi.',
  },
  '/paket': {
    title: 'Paket dan Harga Langganan Laundry',
    description:
      'Bandingkan paket bulanan, semester, dan tahunan Mumix Laundry. Semua durasi mencakup fitur kasir, nota digital, dan pengelolaan usaha laundry.',
  },
  '/faq': {
    title: 'Pertanyaan Umum Aplikasi Laundry',
    description:
      'Jawaban tentang nota digital, pelacakan cucian, pembayaran, dan penggunaan aplikasi kasir laundry Mumix.',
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
