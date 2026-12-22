import OperationsLanding from './components/operations-landing.jsx';
import EcosystemFooter from './components/ecosystem-footer.jsx';
import { db } from '../server/db.mjs';

export const dynamic = 'force-dynamic';

const marketing = {
  eyebrow: "MUMIX ABSEN · KEHADIRAN DIGITAL",
  title: "Atur shift.",
  emphasis: "Catat kehadiran.",
  description: "Kelola jadwal kerja, kehadiran karyawan, izin dan koreksi dalam satu sistem berbasis web.",
  benefits: ["QR & lokasi","Shift kerja","Rekap kehadiran"],
  preview: {
    "icon": "attendance",
    "title": "Kehadiran hari ini",
    "status": "Hadir",
    "headerPositive": true,
    "highlight": {
      "icon": "qr",
      "title": "Absensi masuk",
      "description": "Shift pagi · 08.00–17.00"
    },
    "rows": [
      {
        "title": "QR absensi",
        "value": "Valid",
        "tone": "positive"
      },
      {
        "title": "Lokasi kerja",
        "value": "Valid",
        "tone": "positive"
      }
    ],
    "totalLabel": "Waktu masuk",
    "total": "07.58",
    "confirmation": "Kehadiran tercatat"
  },
  featuresTitle: "Satu sistem, dari shift hingga rekap kehadiran",
  featuresDescription: "Dirancang untuk pengelola satu lokasi usaha.",
  features: [
    ["calendar","Jadwal dan shift kerja","Kelola jadwal tetap maupun sistem shift karyawan."],
    ["qr","QR dan lokasi","Validasi QR dan lokasi kerja pada saat absensi masuk atau pulang."],
    ["clock","Rekap keterlambatan","Hitung keterlambatan dan durasi kerja berdasarkan jadwal."],
    ["approve","Izin dan koreksi","Ajukan izin, sakit, cuti dan koreksi untuk persetujuan pengelola."],
    ["timer","Durasi lembur","Catat durasi lembur tanpa penghitungan penggajian."],
    ["chart","Laporan kehadiran","Pantau riwayat kehadiran dan ekspor laporan PDF atau Excel."],
  ],
  steps: [
    ["calendar","Atur jadwal kerja","Pengelola menetapkan lokasi, jadwal dan shift karyawan."],
    ["qr","Pindai QR absensi","Karyawan melakukan absensi masuk dan pulang dengan validasi lokasi."],
    ["approve","Pantau kehadiran","Pengelola memeriksa rekap, izin dan permintaan koreksi."],
  ],
  faq: [
    ["Apakah perlu mesin fingerprint?","Tidak. Absensi menggunakan perangkat dengan browser, QR dan validasi lokasi."],
    ["Apakah setiap karyawan memiliki akun?","Ya. Setiap karyawan menggunakan akunnya sendiri dan hanya dapat melihat datanya sendiri."],
    ["Apakah mendukung penggajian?","Tidak. MUMIX Absen berfokus pada kehadiran, jadwal, izin, koreksi dan durasi lembur."],
    ["Bagaimana jika langganan berakhir?","Riwayat dapat dibaca, sedangkan perubahan data dibatasi."],
  ],
};
const details = {
  product: 'Absen',
  features: ["Jadwal kerja", "QR dan lokasi", "Izin dan koreksi", "Lembur dalam durasi", "Laporan PDF/Excel"],
  scope: 'Satu lokasi usaha',
  expiry: 'Histori dapat dibaca; perubahan data dibatasi.',
};

export default async function Page() {
  const { rows: plans } = await db('control').query(
    'SELECT id,name,description,duration_days,price,regular_price,featured FROM plans WHERE active ORDER BY price,duration_days,id LIMIT 100',
  );

  return (
    <>
      <OperationsLanding
        product="Absen"
        marketing={marketing}
        details={details}
        plans={plans}
        phone={process.env.WHATSAPP_NUMBER}
      />
      <EcosystemFooter />
    </>
  );
}
