import OperationsLanding from './components/operations-landing.jsx';
import EcosystemFooter from './components/ecosystem-footer.jsx';
import { db } from '../server/db.mjs';
import { signupEnabled } from '../server/signup.mjs';
import { faqs, details } from '../content/product.mjs';
import { pageMetadata, site } from '../seo/site.mjs';
import { softwareApplicationSchema } from '../seo/schema.mjs';
import JsonLd from '../seo/json-ld.jsx';
import EcosystemLinks from './components/ecosystem-links.jsx';

export const dynamic = 'force-dynamic';
export const metadata = pageMetadata('/');

const marketing = {
  eyebrow: "MUMIX KOS · UNTUK PENGELOLA KOS",
  title: "Kelola kamar.",
  emphasis: "Catat sewa.",
  description: "Kelola penghuni, tagihan berkala dan pembayaran sewa dalam satu sistem yang mudah digunakan.",
  benefits: ["Kamar & penghuni","Tagihan otomatis","Portal privat"],
  preview: {
    "icon": "house",
    "title": "Ringkasan kamar",
    "status": "3 kamar",
    "rows": [
      {
        "title": "Kamar 01",
        "description": "Tagihan Desember",
        "value": "Lunas",
        "tone": "positive"
      },
      {
        "title": "Kamar 02",
        "description": "Tagihan Desember",
        "value": "Belum lunas",
        "tone": "neutral"
      },
      {
        "title": "Kamar 03",
        "description": "Siap disewakan",
        "value": "Tersedia",
        "tone": "positive"
      }
    ],
    "totalLabel": "Tagihan belum lunas",
    "total": "Rp750.000",
    "confirmation": "Tagihan sewa tercatat"
  },
  featuresTitle: "Satu sistem, dari kamar hingga laporan",
  featuresDescription: "Dirancang untuk pengelola satu rumah kos.",
  features: [
    ["bed","Kamar dan penghuni","Kelola kamar, penghuni dan periode sewa bulanan atau tahunan."],
    ["receipt","Tagihan otomatis","Terbitkan tagihan sewa berkala, listrik, air dan biaya tambahan."],
    ["wallet","Pembayaran dan deposit","Catat pembayaran sebagian atau lunas, deposit dan pengembaliannya."],
    ["link","Portal penghuni","Bagikan tautan privat tagihan dan pembayaran tanpa akun penghuni."],
    ["door","Informasi kamar kosong","Publikasikan ketersediaan kamar tanpa menampilkan identitas penghuni."],
    ["chart","Laporan sewa","Pantau tagihan, pembayaran dan riwayat serta unduh laporan PDF atau Excel."],
  ],
  steps: [
    ["key","Atur kamar dan sewa","Daftarkan kamar, penghuni dan periode sewa yang disepakati."],
    ["calendar","Tagihan diterbitkan","Tagihan dibuat sesuai periode dan dapat dilihat melalui portal privat."],
    ["check","Catat pembayaran","Pengelola mencatat pembayaran dan memantau kewajiban yang tersisa."],
  ],
  faq: faqs,
};

export default async function Page() {
  const { rows: plans } = await db('control').query(
    'SELECT id,name,description,duration_days,price,regular_price,featured FROM plans WHERE active ORDER BY price,duration_days,id LIMIT 100',
  );

  return (
    <>
      <OperationsLanding
        product="Kos"
        marketing={marketing}
        details={details}
        plans={plans}
        phone={process.env.WHATSAPP_NUMBER}
        signupEnabled={await signupEnabled()}
      />
      <JsonLd data={softwareApplicationSchema({ site, description: site.description, features: details.features, plans })} />
      <EcosystemLinks current="kos" />
      <EcosystemFooter />
    </>
  );
}
