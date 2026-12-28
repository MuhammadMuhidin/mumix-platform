import Link from 'next/link';
import SubscriptionPlans from "../../components/subscription-plans";
import { ScrollReveal } from "../../components/scroll-reveal.jsx";
import EcosystemFooter from "../../components/ecosystem-footer";
import SubscriptionCard from "../../components/subscription-card";
import { db } from "@/shared/db";
import { monthlyEquivalent, savingsTenths } from "@/modules/subscription/plan-pricing";
import { pageMetadata } from "../../../seo/site.mjs";

export const metadata = pageMetadata("/paket");
export const dynamic = "force-dynamic";

const packageDetails = {
  product: "Mumix Resto",
  features: ["Menu digital: kategori, foto, variasi dan tambahan", "QR unik per meja; pengunjung tidak perlu akun", "Jadwal operasional, jeda penerimaan dan ketersediaan menu", "Pengelolaan meja, akun pemilik dan kasir", "Konfirmasi pesanan dan pembayaran tunai/nontunai manual", "Struk dan tiket dapur 58/80 mm melalui browser", "Pengaturan pajak dan biaya layanan", "Laporan transaksi lunas, menu terlaris, metode pembayaran, kasir dan jam ramai", "Ekspor laporan Excel"],
  scope: "Satu outlet",
  expiry: "Operasional berhenti; pemilik tetap dapat membaca dan mengekspor riwayat.",
};
const rupiah = (value: bigint) => "Rp" + value.toLocaleString("id-ID");

export default async function PaketPage() {
  const number = process.env.WHATSAPP_NUMBER;
  const contact = number && /^\d{8,15}$/.test(number) ? `https://wa.me/${number}` : null;
  const plans = await db("control").plan.findMany({
    where: { active: true },
    select: { id: true, name: true, description: true, duration_days: true, price: true, regular_price: true, featured: true },
    orderBy: [{ duration_days: "asc" }, { price: "asc" }],
  });
  return (
    <ScrollReveal className="mumix-product-landing order-landing">
      <section className="marketing-section" id="paket" tabIndex={-1}>
        <div className="section-heading">
          <p className="eyebrow">Paket berlangganan</p>
          <h1>Paket langganan Mumix Resto</h1>
          <p>Satu outlet, seluruh fitur. Pilih masa langganan sesuai kebutuhan usaha kuliner Anda.</p>
        </div>
        <SubscriptionPlans>
          {plans.map((plan) => {
            const savings = savingsTenths(plan.price, plan.regular_price);
            const monthly = monthlyEquivalent(plan.price, plan.duration_days);
            const price = rupiah(plan.price);
            const reference = plan.regular_price !== null && savings !== null ? rupiah(plan.regular_price) : null;
            const savingLabel = savings !== null && savings > 0 ? (savings / 10).toLocaleString("id-ID", { maximumFractionDigits: 1 }) : null;
            const href = contact ? contact + "?text=" + encodeURIComponent(["Halo MUMIX, saya ingin memesan paket Mumix Resto.", "Paket: " + plan.name, "Durasi: " + plan.duration_days + " hari", "Harga: " + price].join("\n")) : null;
            return <SubscriptionCard key={plan.id} name={plan.name} price={price} duration={plan.duration_days + " hari"} reference={reference} savings={savingLabel} monthly={monthly !== null ? rupiah(monthly) : null} featured={Boolean(plan.featured)} description={plan.description ?? null} href={href} details={packageDetails} />;
          })}
        </SubscriptionPlans>
        <p>Memiliki pertanyaan sebelum berlangganan? <Link href="/faq">Baca pertanyaan umum Mumix Resto</Link>.</p>
      </section>
      <EcosystemFooter />
    </ScrollReveal>
  );
}
