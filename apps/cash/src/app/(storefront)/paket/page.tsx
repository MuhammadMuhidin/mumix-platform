import SubscriptionPlans from "../../components/subscription-plans";
import { ScrollReveal } from "../../components/scroll-reveal.jsx";
import EcosystemFooter from "../../components/ecosystem-footer";
import { publicPlans } from "@/modules/transparency/service";
import { formatMoney } from "@/modules/finance/input";
import { config } from "@/shared/config";
import SubscriptionCard from "../../components/subscription-card";
import { presentPlans } from "../../plan-presentation";
import { packageDetails } from "../../../content/product.mjs";
import { pageMetadata } from "../../../seo/site.mjs";

export const metadata = pageMetadata("/paket");
export const dynamic = "force-dynamic";

export default async function PaketPage() {
  const plans = await publicPlans();
  const cards = presentPlans(plans);
  const wa = config().WHATSAPP_NUMBER;
  return (
    <ScrollReveal className="landing">
      <section className="landing-section" id="paket" tabIndex={-1}>
        <p className="eyebrow">Paket berlangganan</p>
        <h1>Paket langganan Mumix Kas</h1>
        <p>Satu kas bersama, seluruh fitur. Pilih masa langganan sesuai kebutuhan bendahara.</p>
        <SubscriptionPlans>
          {cards.map((plan) => {
            const price = formatMoney(plan.price);
            const reference = plan.referencePrice !== null ? formatMoney(plan.referencePrice) : null;
            const savings = plan.savings > 0 ? String(plan.savings) : null;
            const href = wa ? `https://wa.me/${wa}?text=${encodeURIComponent([
              "Halo MUMIX, saya ingin memesan paket Mumix Kas.",
              "Paket: " + plan.name,
              "Durasi: " + plan.days + " hari",
              "Harga: " + price,
            ].join("\n"))}` : null;
            return <SubscriptionCard key={plan.name} name={plan.name} price={price} duration={plan.days + " hari"}
              reference={reference} savings={savings} monthly={plan.monthlyPriceEquivalent !== null ? formatMoney(plan.monthlyPriceEquivalent) : null}
              featured={plan.bestValue} description={plan.description} href={href} details={packageDetails} />;
          })}
        </SubscriptionPlans>
        <p>Memiliki pertanyaan sebelum berlangganan? <a href="/faq">Baca pertanyaan umum Mumix Kas</a>.</p>
      </section>
      <EcosystemFooter />
    </ScrollReveal>
  );
}
