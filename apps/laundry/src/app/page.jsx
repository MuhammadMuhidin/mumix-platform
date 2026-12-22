import OperationsLanding from './components/operations-landing.jsx';
import EcosystemFooter from './components/ecosystem-footer.jsx';
import { db } from '../server/db.mjs';

export const dynamic = 'force-dynamic';

const marketing = {
  eyebrow: "MUMIX LAUNDRY · UNTUK USAHA LAUNDRY",
  title: "Terima cucian.",
  emphasis: "Pantau proses.",
  description: "Kelola penerimaan, pengerjaan, pembayaran dan pengambilan cucian dalam satu sistem.",
  benefits: ["Kiloan & satuan","Pelacakan cucian","Nota digital"],
  preview: {
    "icon": "laundry",
    "title": "Pesanan #001",
    "status": "Siap diambil",
    "headerPositive": true,
    "rows": [
      {
        "title": "Cuci & setrika",
        "description": "5 kg",
        "value": "Rp35.000"
      },
      {
        "title": "Diterima",
        "description": "Cucian dicatat",
        "value": "Selesai",
        "tone": "positive"
      },
      {
        "title": "Diproses",
        "description": "Pengerjaan selesai",
        "value": "Selesai",
        "tone": "positive"
      }
    ],
    "totalLabel": "Total pesanan",
    "total": "Rp35.000",
    "confirmation": "Lunas · siap diambil"
  },
  featuresTitle: "Satu sistem, dari penerimaan hingga pengambilan",
  featuresDescription: "Dirancang untuk operasional satu outlet laundry.",
  features: [
    ["scale","Kiloan dan satuan","Atur tarif layanan berdasarkan berat cucian atau jumlah item."],
    ["laundry","Status pengerjaan","Pantau cucian dari diterima, diproses, siap diambil hingga diambil."],
    ["wallet","Pembayaran","Catat pembayaran saat penerimaan atau sebelum cucian diambil."],
    ["receipt","Nota digital dan PDF","Bagikan nota dan tautan privat pesanan tanpa akun pelanggan."],
    ["clock","Estimasi selesai","Perkirakan waktu penyelesaian berdasarkan durasi layanan yang dipilih."],
    ["chart","Laporan usaha","Pantau riwayat pesanan dan pembayaran, serta ekspor PDF atau Excel."],
  ],
  steps: [
    ["clipboard","Terima cucian","Catat berat atau item, layanan, tarif dan estimasi selesai."],
    ["laundry","Proses pesanan","Perbarui status pengerjaan secara berurutan hingga siap diambil."],
    ["check","Serahkan cucian","Pastikan pembayaran lunas sebelum mencatat pengambilan."],
  ],
  faq: [
    ["Apakah pelanggan perlu membuat akun?","Tidak. Pelanggan dapat melihat pesanan melalui tautan privat."],
    ["Apakah mendukung laundry kiloan dan satuan?","Ya. Tarif dapat ditetapkan berdasarkan berat atau jumlah item."],
    ["Kapan pembayaran dilakukan?","Pembayaran dapat diterima saat cucian masuk atau sebelum diambil. Cucian harus lunas sebelum diserahkan."],
    ["Bagaimana jika langganan berakhir?","Riwayat dapat dibaca, sedangkan perubahan data dibatasi."],
  ],
};
const details = {
  product: 'Laundry',
  features: ["Kiloan dan satuan", "Status pengerjaan", "Pembayaran dan pengambilan", "Nota privat", "Laporan PDF/Excel"],
  scope: 'Satu outlet',
  expiry: 'Histori dapat dibaca; perubahan data dibatasi.',
};

export default async function Page() {
  const { rows: plans } = await db('control').query(
    'SELECT id,name,description,duration_days,price,regular_price,featured FROM plans WHERE active ORDER BY price,duration_days,id LIMIT 100',
  );

  return (
    <>
      <OperationsLanding
        product="Laundry"
        marketing={marketing}
        details={details}
        plans={plans}
        phone={process.env.WHATSAPP_NUMBER}
      />
      <EcosystemFooter />
    </>
  );
}
