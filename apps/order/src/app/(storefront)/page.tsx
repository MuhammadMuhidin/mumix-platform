import SubscriptionPlans from '../components/subscription-plans';
import { ScrollReveal } from '../components/scroll-reveal.jsx';
import EcosystemFooter from '../components/ecosystem-footer';
import SubscriptionCard from '../components/subscription-card';
const packageDetails={product:"Mumix Resto",features:["Menu digital: kategori, foto, variasi dan tambahan","QR unik per meja; pengunjung tidak perlu akun","Jadwal operasional, jeda penerimaan dan ketersediaan menu","Pengelolaan meja, akun pemilik dan kasir","Konfirmasi pesanan dan pembayaran tunai/nontunai manual","Struk dan tiket dapur 58/80 mm melalui browser","Pengaturan pajak dan biaya layanan","Laporan transaksi lunas, menu terlaris, metode pembayaran, kasir dan jam ramai","Ekspor laporan Excel"],scope:"Satu outlet",expiry:"Operasional berhenti; pemilik tetap dapat membaca dan mengekspor riwayat."};
import {db} from "@/shared/db";
import {monthlyEquivalent,savingsTenths} from "@/modules/subscription/plan-pricing";
import {Icon,type IconName} from "../components/icons";
import {pageMetadata,site} from "../../seo/site.mjs";
import {softwareApplicationSchema} from "../../seo/schema.mjs";
import JsonLd from "../../seo/json-ld.jsx";
import EcosystemLinks from "../components/ecosystem-links.jsx";
export const dynamic="force-dynamic";
export const metadata=pageMetadata("/");
const rupiah=(v:bigint)=>"Rp"+v.toLocaleString("id-ID");
const features:{icon:IconName;title:string;description:string}[]=[
 {icon:"qr",title:"QR setiap meja",description:"Pengunjung cukup memindai QR, tanpa mengunduh aplikasi atau membuat akun."},
 {icon:"menu",title:"Menu digital",description:"Kelola foto, harga, variasi, tambahan dan ketersediaan menu."},
 {icon:"card",title:"Pembayaran di kasir",description:"Periksa pesanan, konfirmasi pembayaran tunai atau nontunai, lalu cetak struk."},
 {icon:"chart",title:"Laporan penjualan",description:"Pantau transaksi lunas, menu terlaris, kinerja kasir dan ekspor Excel."}
];
const faqs=[["Apakah pengunjung perlu login?","Tidak. Pengunjung cukup memindai QR meja dan menunjukkan nomor pesanan kepada kasir."],["Bagaimana pembayaran dilakukan?","Kasir memeriksa pesanan dan mengonfirmasi pembayaran secara manual. Tidak ada payment gateway atau biaya transaksi dari Mumix Resto."],["Apakah mendukung printer thermal?","Struk dan tiket dapur dapat dicetak melalui dialog browser dengan format 58 mm atau 80 mm sesuai dukungan perangkat dan printer."],["Bagaimana jika langganan berakhir?","Operasional berhenti. Pemilik tetap bisa membaca dan mengekspor riwayat."]]
export default async function Home(){
 const number=process.env.WHATSAPP_NUMBER;
 const contact=number&&/^\d{8,15}$/.test(number)?`https://wa.me/${number}`:null;
 const plans=await db("control").plan.findMany({where:{active:true},select:{id:true,name:true,description:true,duration_days:true,price:true,regular_price:true,featured:true},orderBy:[{duration_days:"asc"},{price:"asc"}]});
 return <ScrollReveal className="mumix-product-landing order-landing"><section className="hero mumix-landing-hero" id="beranda"><div className="hero-copy"><p className="eyebrow">Mumix Resto · untuk usaha kuliner</p><h1>Pesan dari meja. <em>Bayar di kasir.</em></h1><p>Permudah pengunjung memilih menu, kasir memproses pembayaran, dan pemilik memantau penjualan dalam satu sistem.</p><div className="mumix-hero-benefits"><span>QR meja</span><span>Menu digital</span><span>Laporan penjualan</span></div></div>
 <div className="hero-art" aria-label="Contoh tampilan alur pesanan"><div className="hero-preview"><div className="summary"><span className="icon-tile"><Icon name="coffee"/></span><span className="badge"><Icon name="check" size={14}/> Lunas</span></div><div><p className="eyebrow">Pesanan #001 · Meja 03</p><h2>Contoh pesanan</h2></div>{[["Nasi goreng","1 porsi","Rp25.000"],["Es teh","2 gelas","Rp10.000"]].map(([name,qty,price])=><div key={name} className="preview-row"><span className="icon-tile"><Icon name="bag"/></span><div><strong>{name}</strong><small>{qty}</small></div><strong>{price}</strong></div>)}<div className="summary"><strong>Total</strong><h2>Rp35.000</h2></div><span className="cta"><Icon name="check" size={16}/> Pembayaran tercatat</span></div><p className="preview-caption">Contoh tampilan · bukan transaksi aktual</p></div></section>
 <section className="marketing-section"><div className="section-heading" data-reveal><p className="eyebrow">Fitur</p><h2>Satu sistem, dari meja sampai laporan</h2><p>Dirancang untuk operasional restoran, kedai dan kafe.</p></div><div className="grid mumix-feature-grid" data-reveal-group>{features.map(f=><article className="panel feature-card mumix-feature-card" key={f.title}><span className="icon-tile"><Icon name={f.icon}/></span><h3>{f.title}</h3><p>{f.description}</p></article>)}</div></section>
 <section className="marketing-section"><div className="section-heading" data-reveal><h2>Cara kerja</h2></div><div className="steps-grid mumix-feature-grid" data-reveal-group>{[["Pindai QR meja","Pengunjung melihat menu dan membuat pesanan."],["Konfirmasi di kasir","Kasir memastikan rincian dan ketersediaan sebelum menerima pembayaran."],["Selesai dan tercatat","Struk tersedia setelah lunas; penjualan masuk ke laporan pemilik."]].map(([title,description],i)=><article className="step-card mumix-feature-card" key={title}><span className="step-number">0{i+1}</span><h3>{title}</h3><p>{description}</p></article>)}</div></section>
 <section className="marketing-section" id="paket" tabIndex={-1}><div className="section-heading" data-reveal><h2>Paket langganan</h2><p>Satu outlet, seluruh fitur. Pilih masa langganan sesuai kebutuhan.</p></div><SubscriptionPlans>{plans.map(p=>{
 const savings=savingsTenths(p.price,p.regular_price),monthly=monthlyEquivalent(p.price,p.duration_days);
 const price=rupiah(p.price),reference=p.regular_price!==null&&savings!==null?rupiah(p.regular_price):null,savingLabel=savings!==null&&savings>0?(savings/10).toLocaleString("id-ID",{maximumFractionDigits:1}):null;
 const href=contact?contact+"?text="+encodeURIComponent(["Halo MUMIX, saya ingin memesan paket Mumix Resto.","Paket: "+p.name,"Durasi: "+p.duration_days+" hari","Harga: "+price,...(reference!==null?["Harga normal: "+reference,...(savingLabel?["Hemat: "+savingLabel+"%"]:[])]:[])].join("\n")):null;
 return <SubscriptionCard key={p.id} name={p.name} price={price} duration={p.duration_days+" hari"} reference={reference} savings={savingLabel} monthly={monthly!==null?rupiah(monthly):null} featured={Boolean(p.featured)} description={p.description??null} href={href} details={packageDetails}/>;
 })}</SubscriptionPlans></section>
 <section className="marketing-section"><h2 data-reveal>Pertanyaan umum</h2><div className="faq-list">{faqs.map(([q,a])=><details key={q} data-reveal><summary>{q}</summary><p>{a}</p></details>)}</div></section>
 <JsonLd data={softwareApplicationSchema({site,description:site.description,features:features.map(f=>f.title),plans})}/>
 <EcosystemLinks current="order" />
 <EcosystemFooter />
 </ScrollReveal>;
}
