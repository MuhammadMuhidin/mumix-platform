import { ScrollReveal } from './scroll-reveal.jsx';
import Link from 'next/link';
import SubscriptionCard from './subscription-card.jsx';
import SubscriptionPlans from './subscription-plans.jsx';

const rupiah = (value) => 'Rp ' + Number(value).toLocaleString('id-ID');

const iconPaths = {
  house: 'M3 11 12 3l9 8v10H3zM9 21v-7h6v7',
  bed: 'M3 5v16m18 0v-9H3m0 5h18M7 12V8h5v4m0-4h6a3 3 0 0 1 3 3',
  receipt: 'M5 3h14v18l-3-2-4 2-4-2-3 2zM8 8h8m-8 4h8m-8 4h4',
  wallet: 'M3 5h18v14H3zM3 10h18m-6 5h6',
  link: 'M10 13l4-4m-5 7-2 2a4 4 0 0 1-6-6l4-4a4 4 0 0 1 6 0m2 0 2-2a4 4 0 0 1 6 6l-4 4a4 4 0 0 1-6 0',
  door: 'M4 21h16M6 21V3h10v18m-3-9h.01M16 7h4v14',
  chart: 'M3 3v18h18M7 16v-4m5 4V7m5 9v-7',
  key: 'M15 3a6 6 0 1 0 0 12 6 6 0 0 0 0-12M11 13 3 21v-4l3-3h3',
  calendar: 'M4 5h16v16H4zM8 3v4m8-4v4M4 10h16',
  check: 'M5 12l4 4L19 6',
  laundry: 'M5 3h14v18H5zM5 8h14M8 5.5h.01M11 5.5h.01M12 10a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9',
  scale: 'M12 3v18M5 21h14M3 7h18M5 7l-4 8h8zm14 0-4 8h8z',
  clock: 'M12 7v5l3 2M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18',
  clipboard: 'M9 3h6v4H9zM9 5H5v16h14V5h-4M8 11h8m-8 4h8',
  attendance: 'M5 4h14v17H5zM9 3v3M15 3v3M5 8h14M8 14l3 3 5-6',
  qr: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h3v3h-3zM21 14v7h-7M17 17v4',
  approve: 'M9 3h6v4H9zM9 5H5v16h14V5h-4M8 14l3 3 5-6',
  timer: 'M9 2h6M12 2v3M19 5l2 2M12 8v5l3 2M12 5a8 8 0 1 0 0 16 8 8 0 0 0 0-16',
};

function Icon({ name, size = 24 }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={iconPaths[name]} /></svg>;
}

function FeatureGrid({ items }) {
  return (
    <div className="mumix-feature-grid" data-reveal-group>
      {items.map(([icon, title, description]) => (
        <article className="mumix-feature-card" key={title}>
          <span className="icon-tile"><Icon name={icon} /></span>
          <h3>{title}</h3>
          <p>{description}</p>
        </article>
      ))}
    </div>
  );
}

function ProductPreview({ preview }) {
  return (
    <figure className="hero-art operations-art">
      <div className="hero-preview operations-preview">
        <div className="operations-preview-head">
          <span className="icon-tile"><Icon name={preview.icon} /></span>
          <strong>{preview.title}</strong>
          <span className={'operations-preview-pill' + (preview.headerPositive ? ' is-positive' : '')}>{preview.status}</span>
        </div>
        {preview.highlight && (
          <div className="operations-preview-highlight">
            <Icon name={preview.highlight.icon} size={42} />
            <div><strong>{preview.highlight.title}</strong><small>{preview.highlight.description}</small></div>
          </div>
        )}
        {preview.rows.map(({ title, description, value, tone }) => (
          <div className="operations-preview-row" key={title}>
            <div><strong>{title}</strong>{description && <small>{description}</small>}</div>
            {tone ? <span className={'operations-preview-pill' + (tone === 'positive' ? ' is-positive' : '')}>{value}</span> : <strong>{value}</strong>}
          </div>
        ))}
        <div className="operations-preview-total"><small>{preview.totalLabel}</small><strong>{preview.total}</strong></div>
        <div className="cta operations-preview-confirm"><Icon name="check" size={18} />{preview.confirmation}</div>
      </div>
      <figcaption>Contoh tampilan · bukan data aktual</figcaption>
    </figure>
  );
}

export default function OperationsLanding({ product, marketing, details, plans, phone, signupEnabled = false }) {
  const contact = /^\d{8,15}$/.test(phone ?? '') ? 'https://wa.me/' + phone : null;

  return (
    <ScrollReveal className="landing mumix-product-landing mumix-operations-landing">
      <section className="operations-hero mumix-landing-hero" id="beranda">
        <div>
          <p className="eyebrow">{marketing.eyebrow}</p>
          <h1>{marketing.title}<br /><em>{marketing.emphasis}</em></h1>
          <p>{marketing.description}</p>
          {signupEnabled && <Link className="primary-link" href="/register">Coba gratis 30 hari</Link>}
          <div className="mumix-hero-benefits">
            {marketing.benefits.map((benefit) => <span key={benefit}>{benefit}</span>)}
          </div>
        </div>
        <ProductPreview preview={marketing.preview} />
      </section>

      <section id="fitur" className="marketing-section">
        <div className="section-heading" data-reveal>
          <p className="eyebrow">Fitur</p>
          <h2>{marketing.featuresTitle}</h2>
          <p>{marketing.featuresDescription}</p>
        </div>
        <FeatureGrid items={marketing.features} />
      </section>

      <section className="marketing-section">
        <div className="section-heading" data-reveal><h2>Cara kerja</h2></div>
        <FeatureGrid items={marketing.steps} />
      </section>

      <section className="marketing-section" id="paket" tabIndex={-1} aria-labelledby="plans-heading">
        <div className="section-heading" data-reveal>
          <h2 id="plans-heading">Paket langganan</h2>
          <p>{details.scope}, seluruh fitur. Pilih masa langganan sesuai kebutuhan.</p>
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

      <section id="faq" className="marketing-section">
        <div className="section-heading" data-reveal><h2>Pertanyaan umum</h2></div>
        <div className="operations-faq">
          {marketing.faq.map(([question, answer]) => (
            <details key={question} data-reveal>
              <summary>{question}</summary>
              <p>{answer}</p>
            </details>
          ))}
        </div>
      </section>
    </ScrollReveal>
  );
}
