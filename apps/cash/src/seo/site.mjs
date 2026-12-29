export const site = {
  id: 'cash',
  baseUrl: 'https://kas.mumix.biz.id',
  name: 'Mumix Kas',
  title: 'Mumix Kas — Aplikasi Buku Kas Bersama dan Iuran',
  description:
    'Aplikasi buku kas bersama untuk pemasukan, pengeluaran, iuran, pembayaran anggota, saldo, dan laporan keuangan yang transparan.',
  themeColor: '#245bc2',
  backgroundColor: '#eaf0fc',
  ogImage: '/og/cash.png',
};

export const pages = {
  '/': {
    title: 'Aplikasi Buku Kas Bersama dan Iuran Anggota',
    description:
      'Catat pemasukan dan pengeluaran, tagih iuran, terima bukti pembayaran, dan bagikan laporan kas yang Anda pilih kepada anggota.',
  },
  '/paket': {
    title: 'Paket dan Harga Langganan Buku Kas',
    description:
      'Bandingkan paket bulanan, semester, dan tahunan Mumix Kas untuk satu kas bersama dengan fitur iuran, portal anggota, dan laporan.',
  },
  '/faq': {
    title: 'Pertanyaan Umum Aplikasi Buku Kas',
    description:
      'Jawaban tentang akses laporan, bukti pembayaran, portal anggota, peran bendahara, dan masa aktif langganan Mumix Kas.',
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
