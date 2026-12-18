import OperationsLanding from './components/operations-landing.jsx';
import { db } from '../server/db.mjs';

export const dynamic = 'force-dynamic';

const features = ['Kamar dan penghuni', 'Tagihan otomatis', 'Pembayaran dan deposit'];
const details = {
  product: 'Kos',
  features: ["Kamar dan penghuni", "Tagihan berkala", "Pembayaran dan deposit", "Portal privat", "Laporan PDF/Excel"],
  scope: 'Satu rumah kos',
  expiry: 'Histori dapat dibaca; perubahan data dibatasi.',
};

export default async function Page() {
  const { rows: plans } = await db('control').query(
    'SELECT id,name,description,duration_days,price,regular_price,featured FROM plans WHERE active ORDER BY featured DESC,price,id LIMIT 100',
  );

  return (
    <OperationsLanding
      product="Kos"
      title="Kelola kamar, penghuni, tagihan dan pembayaran sewa."
      features={features}
      details={details}
      plans={plans}
      phone={process.env.WHATSAPP_NUMBER}
    />
  );
}
