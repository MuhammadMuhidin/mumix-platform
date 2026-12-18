import OperationsLanding from './components/operations-landing.jsx';
import { db } from '../server/db.mjs';

export const dynamic = 'force-dynamic';

const features = ['Kiloan dan satuan', 'Pelacakan cucian', 'Nota dan pembayaran'];
const details = {
  product: 'Laundry',
  features: ["Kiloan dan satuan", "Status pengerjaan", "Pembayaran dan pengambilan", "Nota privat", "Laporan PDF/Excel"],
  scope: 'Satu outlet',
  expiry: 'Histori dapat dibaca; perubahan data dibatasi.',
};

export default async function Page() {
  const { rows: plans } = await db('control').query(
    'SELECT id,name,description,duration_days,price,regular_price,featured FROM plans WHERE active ORDER BY featured DESC,price,id LIMIT 100',
  );

  return (
    <OperationsLanding
      product="Laundry"
      title="Kelola penerimaan cucian, pengerjaan dan pengambilan."
      features={features}
      details={details}
      plans={plans}
      phone={process.env.WHATSAPP_NUMBER}
    />
  );
}
