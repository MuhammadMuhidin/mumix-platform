import Link from 'next/link';
import SubscriptionPlans from '../components/subscription-plans';
import { ScrollReveal } from '../components/scroll-reveal.jsx';
import EcosystemFooter from '../components/ecosystem-footer';
import SubscriptionCard from '../components/subscription-card';
import { packageDetails } from '../../content/product.mjs';
import { publicPackages } from '../../server/packages.mjs';
import { signupEnabled } from '../../server/signup.mjs';
import { savingsTenths, monthlyEquivalent } from '../../domain/plan-pricing.mjs';
import { pageMetadata } from '../../seo/site.mjs';

export const metadata = pageMetadata('/paket');
export const dynamic = 'force-dynamic';

const money = (value) => 'Rp' + BigInt(value).toLocaleString('id-ID');

export default async function PaketPage() {
  const plans = await publicPackages();
  const trialOpen = await signupEnabled();
  const number = process.env.WHATSAPP_NUMBER;
  const contact = number && /^\d{8,15}$/.test(number) ? 'https://wa.me/' + number : null;
  return (
    <ScrollReveal className="mumix-product-landing booking-landing">
      <section id="paket" tabIndex={-1}>
        <div className="booking-heading">
          <p className="mumix-product-kicker">Paket berlangganan</p>
          <h1>Paket langganan Mumix Reservasi</h1>
          <p>Satu cabang, seluruh fitur. Pilih masa langganan yang sesuai kebutuhan usaha Anda.</p>
        </div>
        {trialOpen && <p><Link className="button" href="/register">Coba gratis 30 hari</Link></p>}
        <SubscriptionPlans>
          {plans.map((plan) => {
            const savings = savingsTenths(plan.price, plan.regular_price);
            const monthly = monthlyEquivalent(plan.price, plan.duration_days);
            const price = money(plan.price);
            const reference = savings !== null ? money(plan.regular_price) : null;
            const savingLabel = savings !== null && savings > 0 ? (savings / 10).toLocaleString('id-ID', { maximumFractionDigits: 1 }) : null;
            const href = contact ? contact + '?text=' + encodeURIComponent(['Halo MUMIX, saya ingin memesan paket Mumix Reservasi.', 'Paket: ' + plan.name, 'Durasi: ' + plan.duration_days + ' hari', 'Harga: ' + price].join('\n')) : null;
            return <SubscriptionCard key={plan.id} name={plan.name} price={price} duration={plan.duration_days + ' hari'} reference={reference} savings={savingLabel} monthly={monthly !== null ? money(monthly) : null} featured={Boolean(plan.featured)} description={plan.description ?? null} href={href} details={packageDetails} />;
          })}
        </SubscriptionPlans>
        <p>Memiliki pertanyaan sebelum berlangganan? <Link href="/faq">Baca pertanyaan umum Mumix Reservasi</Link>.</p>
      </section>
      <EcosystemFooter />
    </ScrollReveal>
  );
}
