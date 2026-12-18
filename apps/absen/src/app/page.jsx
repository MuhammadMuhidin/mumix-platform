import OperationsLanding from './components/operations-landing.jsx';
import { db } from '../server/db.mjs';

export const dynamic = 'force-dynamic';

const features = ['Shift kerja', 'QR dan lokasi', 'Rekap kehadiran'];
const details = {
  product: 'Absen',
  features: ["Jadwal kerja", "QR dan lokasi", "Izin dan koreksi", "Lembur dalam durasi", "Laporan PDF/Excel"],
  scope: 'Satu lokasi usaha',
  expiry: 'Histori dapat dibaca; perubahan data dibatasi.',
};

export default async function Page() {
  const { rows: plans } = await db('control').query(
    'SELECT id,name,description,duration_days,price,regular_price,featured FROM plans WHERE active ORDER BY featured DESC,price,id LIMIT 100',
  );

  return (
    <OperationsLanding
      product="Absen"
      title="Kelola jadwal kerja, kehadiran dan persetujuan izin."
      features={features}
      details={details}
      plans={plans}
      phone={process.env.WHATSAPP_NUMBER}
    />
  );
}
