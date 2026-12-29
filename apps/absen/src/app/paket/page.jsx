import Link from 'next/link';
import SubscriptionPlans from '../components/subscription-plans';
import SubscriptionCard from '../components/subscription-card';
import { ScrollReveal } from '../components/scroll-reveal.jsx';
import EcosystemFooter from '../components/ecosystem-footer.jsx';
import { details } from '../../content/product.mjs';
import { pageMetadata } from '../../seo/site.mjs';
import { db } from '../../server/db.mjs';

export const metadata = pageMetadata('/paket');
export const dynamic = 'force-dynamic';

const rupiah = (value) => 'Rp' + BigInt(value).toLocaleString('id-ID');

export default async function PaketPage() {
  const { rows: plans } = await db('control').query(
    'SELECT id,name,description,duration_days,price,regular_price,featured FROM plans WHERE active ORDER BY price,duration_days,id LIMIT 100',
  );
  const number = process.env.WHATSAPP_NUMBER;
  const contact = /^\d{8,15}$/.test(number ?? '') ? 'https://wa.me/' + number : null;

  return (
    <ScrollReveal className="landing mumix-product-landing mumix-operations-landing">
      <section className="marketing-section" id="paket">
        <div className="section-heading">
          <p className="eyebrow">Paket berlangganan</p>
          <h1>Paket langganan Mumix Absen</h1>
          <p>{details.scope}, seluruh fitur. Pilih masa langganan sesuai kebutuhan pengelolaan kehadiran.</p>
        </div>
        <SubscriptionPlans>
          {plans.map((plan) => (
            <SubscriptionCard
              key={plan.id}
              name={plan.name}
              price={rupiah(plan.price)}
              duration={plan.duration_days + ' hari'}
              reference={plan.regular_price ? rupiah(plan.regular_price) : null}
              savings={plan.regular_price && Number(plan.regular_price) > Number(plan.price)
                ? String(Math.floor((1 - Number(plan.price) / Number(plan.regular_price)) * 100))
                : null}
              monthly={null}
              featured={plan.featured}
              description={plan.description}
              href={contact ? contact + '?text=' + encodeURIComponent('Saya ingin berlangganan MUMIX Absen - ' + plan.name) : null}
              details={details}
            />
          ))}
        </SubscriptionPlans>
        <p>Memiliki pertanyaan sebelum berlangganan? <Link href="/faq">Baca pertanyaan umum Mumix Absen</Link>.</p>
      </section>
      <EcosystemFooter />
    </ScrollReveal>
  );
}
