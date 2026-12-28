export const site = {
  id: 'kos',
  baseUrl: 'https://kos.mumix.biz.id',
  name: 'Mumix Kos',
  title: 'Mumix Kos — Aplikasi Pengelola Kos, Kamar, dan Tagihan',
  description:
    'Aplikasi pengelola kos untuk kamar, penghuni, sewa bulanan atau tahunan, tagihan, pembayaran, deposit, dan portal penghuni privat.',
  themeColor: '#a14a08',
  backgroundColor: '#fff7ed',
  ogImage: '/og/kos.png',
};

export const pages = {
  '/': {
    title: 'Aplikasi Pengelola Kos, Kamar, dan Tagihan',
    description:
      'Kelola kamar, penghuni, tagihan sewa berkala, pembayaran, deposit, dan informasi kamar kosong dengan satu aplikasi pengelola kos.',
  },
  '/paket': {
    title: 'Paket dan Harga Langganan Pengelola Kos',
    description:
      'Bandingkan paket bulanan, semester, dan tahunan Mumix Kos untuk satu rumah kos dengan fitur kamar, tagihan, deposit, dan portal penghuni.',
  },
  '/faq': {
    title: 'Pertanyaan Umum Aplikasi Pengelola Kos',
    description:
      'Jawaban tentang akun penghuni, pembayaran sebagian, sewa bulanan dan tahunan, deposit, serta masa aktif langganan Mumix Kos.',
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
