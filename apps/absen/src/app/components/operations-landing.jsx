import { ScrollReveal } from './scroll-reveal.jsx';
import SubscriptionCard from './subscription-card.jsx';
import SubscriptionPlans from './subscription-plans.jsx';

const rupiah = (value) => 'Rp ' + Number(value).toLocaleString('id-ID');

export default function OperationsLanding({ product, title, features, details, plans, phone }) {
  const contact = /^\d{8,15}$/.test(phone ?? '') ? 'https://wa.me/' + phone : null;

  return (
    <ScrollReveal className="landing mumix-operations-landing">
      <section className="landing-hero mumix-landing-hero" id="beranda">
        <p className="mumix-auth-eyebrow">MUMIX {product.toUpperCase()}</p>
        <h1>{title}</h1>
      </section>

      <div className="mumix-feature-grid" data-reveal-group>
        {features.map((feature) => <article className="mumix-feature-card" key={feature}><h2>{feature}</h2></article>)}
      </div>

      <section className="work-grid" id="paket" tabIndex={-1} aria-labelledby="plans-heading">
        <div className="work-grid" data-reveal>
          <h2 id="plans-heading">Paket langganan</h2>
          <p className="muted">Seluruh paket memiliki fitur yang sama, dengan durasi berbeda.</p>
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
              href={contact ? contact + '?text=' + encodeURIComponent('Saya ingin berlangganan MUMIX ' + product + ' - ' + plan.name) : null}
              details={details}
            />
          ))}
        </SubscriptionPlans>
      </section>
    </ScrollReveal>
  );
}
