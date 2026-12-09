import CopyrightYear from './components/copyright-year';
import { copyrightYear } from './components/copyright-year.mjs';
import SubscriptionCard from './components/subscription-card';
const packageDetails={product:"Mumix Order",features:["Menu digital: kategori, foto, variasi dan tambahan","QR unik per meja; pengunjung tidak perlu akun","Jadwal operasional, jeda penerimaan dan ketersediaan menu","Pengelolaan meja, akun pemilik dan kasir","Konfirmasi pesanan dan pembayaran tunai/nontunai manual","Struk dan tiket dapur 58/80 mm melalui browser","Pengaturan pajak dan biaya layanan","Laporan transaksi lunas, menu terlaris, metode pembayaran, kasir dan jam ramai","Ekspor laporan Excel"],scope:"Satu outlet",expiry:"Operasional berhenti; pemilik tetap dapat membaca dan mengekspor riwayat."};
import {db} from "@/shared/db";
import {monthlyEquivalent,savingsTenths} from "@/modules/subscription/plan-pricing";
import {Icon,type IconName} from "./components/icons";
export const dynamic="force-dynamic";
const rupiah=(v:bigint)=>"Rp"+v.toLocaleString("id-ID");
const features:{icon:IconName;title:string;description:string}[]=[
 {icon:"qr",title:"QR setiap meja",description:"Pengunjung cukup memindai QR, tanpa mengunduh aplikasi atau membuat akun."},
 {icon:"menu",title:"Menu digital",description:"Kelola foto, harga, variasi, tambahan dan ketersediaan menu."},
 {icon:"card",title:"Pembayaran di kasir",description:"Periksa pesanan, konfirmasi pembayaran tunai atau nontunai, lalu cetak struk."},
 {icon:"chart",title:"Laporan penjualan",description:"Pantau transaksi lunas, menu terlaris, kinerja kasir dan ekspor Excel."}
];
const faqs=[["Apakah pengunjung perlu login?","Tidak. Pengunjung cukup memindai QR meja dan menunjukkan nomor pesanan kepada kasir."],["Bagaimana pembayaran dilakukan?","Kasir memeriksa pesanan dan mengonfirmasi pembayaran secara manual. Tidak ada payment gateway atau biaya transaksi dari Mumix Order."],["Apakah mendukung printer thermal?","Struk dan tiket dapur dapat dicetak melalui dialog browser dengan format 58 mm atau 80 mm sesuai dukungan perangkat dan printer."],["Bagaimana jika langganan berakhir?","Operasional berhenti. Pemilik tetap bisa membaca dan mengekspor riwayat."]]
export default async function Home(){
 const number=process.env.WHATSAPP_NUMBER;
 const contact=number&&/^\d{8,15}$/.test(number)?`https://wa.me/${number}`:null;
 const plans=await db("control").plan.findMany({where:{active:true},select:{id:true,name:true,description:true,duration_days:true,price:true,regular_price:true,featured:true},orderBy:[{duration_days:"asc"},{price:"asc"}]});
 return <div className="mumix-product-landing order-landing"><section className="hero" id="beranda"><div className="hero-copy"><p className="eyebrow">Mumix Order · untuk usaha kuliner</p><h1>Pesan dari meja. <em>Bayar di kasir.</em></h1><p>Permudah pengunjung memilih menu, kasir memproses pembayaran, dan pemilik memantau penjualan dalam satu sistem.</p><div className="mumix-hero-benefits"><span>QR meja</span><span>Menu digital</span><span>Laporan penjualan</span></div></div>
 <div className="hero-art" aria-label="Contoh tampilan alur pesanan"><div className="hero-preview"><div className="summary"><span className="icon-tile"><Icon name="coffee"/></span><span className="badge"><Icon name="check" size={14}/> Lunas</span></div><div><p className="eyebrow">Pesanan #001 · Meja 03</p><h2>Contoh pesanan</h2></div>{[["Nasi goreng","1 porsi","Rp25.000"],["Es teh","2 gelas","Rp10.000"]].map(([name,qty,price])=><div key={name} className="preview-row"><span className="icon-tile"><Icon name="bag"/></span><div><strong>{name}</strong><small>{qty}</small></div><strong>{price}</strong></div>)}<div className="summary"><strong>Total</strong><h2>Rp35.000</h2></div><span className="cta"><Icon name="check" size={16}/> Pembayaran tercatat</span></div><p className="preview-caption">Contoh tampilan · bukan transaksi aktual</p></div></section>
 <section className="marketing-section"><div className="section-heading"><p className="eyebrow">Fitur</p><h2>Satu sistem, dari meja sampai laporan</h2><p>Dirancang untuk operasional restoran, kedai dan kafe.</p></div><div className="grid">{features.map(f=><article className="panel feature-card" key={f.title}><span className="icon-tile"><Icon name={f.icon}/></span><h3>{f.title}</h3><p>{f.description}</p></article>)}</div></section>
 <section className="marketing-section"><div className="section-heading"><h2>Cara kerja</h2></div><div className="steps-grid">{[["Pindai QR meja","Pengunjung melihat menu dan membuat pesanan."],["Konfirmasi di kasir","Kasir memastikan rincian dan ketersediaan sebelum menerima pembayaran."],["Selesai dan tercatat","Struk tersedia setelah lunas; penjualan masuk ke laporan pemilik."]].map(([title,description],i)=><article className="step-card" key={title}><span className="step-number">0{i+1}</span><h3>{title}</h3><p>{description}</p></article>)}</div></section>
 <section className="marketing-section" id="paket"><div className="section-heading"><h2>Paket langganan</h2><p>Satu outlet, seluruh fitur. Pilih masa langganan sesuai kebutuhan.</p></div>{plans.length?<div className="mumix-subscription-grid">{plans.map(p=>{
 const savings=savingsTenths(p.price,p.regular_price),monthly=monthlyEquivalent(p.price,p.duration_days);
 const price=rupiah(p.price),reference=p.regular_price!==null&&savings!==null?rupiah(p.regular_price):null,savingLabel=savings!==null&&savings>0?(savings/10).toLocaleString("id-ID",{maximumFractionDigits:1}):null;
 const href=contact?contact+"?text="+encodeURIComponent(["Halo MUMIX, saya ingin memesan paket Mumix Order.","Paket: "+p.name,"Durasi: "+p.duration_days+" hari","Harga: "+price,...(reference!==null?["Harga normal: "+reference,...(savingLabel?["Hemat: "+savingLabel+"%"]:[])]:[])].join("\n")):null;
 return <SubscriptionCard key={p.id} name={p.name} price={price} duration={p.duration_days+" hari"} reference={reference} savings={savingLabel} monthly={monthly!==null?rupiah(monthly):null} featured={Boolean(p.featured)} description={p.description??null} href={href} details={packageDetails}/>;
 })}</div>:<div className="empty-state">Belum ada paket yang tersedia.</div>}</section>
 <section className="marketing-section"><h2>Pertanyaan umum</h2><div className="faq-list">{faqs.map(([q,a])=><details key={q}><summary>{q}</summary><p>{a}</p></details>)}</div></section>
 <footer className="mumix-ecosystem-footer"><p><a href="https://www.mumix.biz.id/" aria-label="© MUMIX — Jelajahi ekosistem MUMIX"><span>© <CopyrightYear initialYear={copyrightYear()} /> MUMIX</span> <span aria-hidden="true">↗</span></a></p></footer>
 </div>;
}
