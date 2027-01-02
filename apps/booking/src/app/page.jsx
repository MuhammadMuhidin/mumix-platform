import SubscriptionPlans from './components/subscription-plans';
import { ScrollReveal } from './components/scroll-reveal.jsx';
import EcosystemFooter from './components/ecosystem-footer';
import SubscriptionCard from './components/subscription-card';
import {signupEnabled} from '../server/signup.mjs';
import Link from 'next/link';
const packageDetails={product:"Mumix Reservasi",features:["Halaman reservasi dan tautan status privat tanpa akun pelanggan","Layanan berdurasi tetap dan sumber daya eksklusif","Jadwal operasional, jeda dan blok jadwal","Reservasi mandiri atau manual; konfirmasi sesuai aturan layanan","Bayar di tempat, DP atau lunas di muka dengan verifikasi manual","Unggah bukti pembayaran, rekonsiliasi dan pencatatan refund","Pembatalan dan perubahan jadwal melalui pengelola","Check-in manual atau QR","Daftar dan kalender reservasi; akun pemilik dan staf","Laporan operasional, pelanggan dan keuangan sesuai hak akses; ekspor Excel/PDF"],scope:"Satu cabang",expiry:"Reservasi baru ditutup; riwayat dan penyelesaian reservasi lama sesuai aturan akun."};
import {publicPackages} from '../server/packages.mjs';
import {savingsTenths,monthlyEquivalent} from '../domain/plan-pricing.mjs';
import {pageMetadata,site} from '../seo/site.mjs';
import {softwareApplicationSchema} from '../seo/schema.mjs';
import JsonLd from '../seo/json-ld.jsx';
import EcosystemLinks from './components/ecosystem-links.jsx';
export const dynamic='force-dynamic';
export const metadata=pageMetadata('/');
const money=v=>'Rp'+BigInt(v).toLocaleString('id-ID');
const paths={calendar:'M4 5h16v16H4zM8 3v4m8-4v4M4 10h16',clock:'M12 7v5l3 2M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18',wallet:'M3 5h18v14H3zM3 10h18m-6 5h6',check:'M5 12l4 4L19 6',chart:'M3 3v18h18M7 16v-4m5 4V7m5 9v-7',users:'M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M4 21v-2a8 8 0 0 1 16 0v2',arrow:'M5 12h14m-6-6 6 6-6 6'};
function Icon({name}){return <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]}/></svg>}
const features=[['calendar','Jadwal dan ketersediaan','Kelola jam operasional, durasi tetap dan fasilitas yang dapat dipesan.'],['users','Reservasi mandiri','Pelanggan memilih layanan dan waktu dari tautan usaha, tanpa membuat akun.'],['wallet','Pembayaran fleksibel','Atur bayar di tempat, DP atau lunas di muka; verifikasi pembayaran secara manual.'],['clock','Perubahan jadwal','Kelola pembatalan, refund dan penjadwalan ulang sesuai aturan layanan.'],['check','Check-in pelanggan','Konfirmasi kedatangan secara manual atau dengan QR check-in.'],['chart','Laporan usaha','Pantau reservasi dan transaksi serta ekspor laporan sesuai hak akses.']];
const faqs=[['Apakah pelanggan perlu akun?','Tidak. Pelanggan menggunakan tautan reservasi usaha dan tautan privat untuk melihat status.'],['Bagaimana cara pembayaran?','Usaha menentukan metode dan syarat pembayaran. Operator memeriksa dana yang diterima; MUMIX tidak memegang dana pelanggan.'],['Apakah bisa digunakan untuk beberapa jenis layanan?','Ya. Satu cabang dapat mengelola beberapa layanan dengan durasi dan harga tetap per sesi.'],['Bagaimana jika langganan berakhir?','Reservasi baru ditutup. Riwayat dan penyelesaian reservasi yang sudah ada tetap dapat diakses sesuai aturan akun.'],['Apakah fitur setiap paket berbeda?','Tidak. Paket langganan mencakup fitur yang sama untuk satu cabang.']];
export default async function Home(){
 const plans=await publicPackages(),trialOpen=await signupEnabled();
 const number=process.env.WHATSAPP_NUMBER;
 const contact=number&&/^\d{8,15}$/.test(number)?'https://wa.me/'+number:null;
 return <ScrollReveal className="mumix-product-landing booking-landing">
 <section className="booking-hero mumix-landing-hero" id="beranda"><div><p className="mumix-product-kicker">MUMIX RESERVASI · RESERVASI DIGITAL</p><h1>Atur jadwal.<br/><em>Terima reservasi.</em></h1><p>Kelola pemesanan jasa dan fasilitas, ketersediaan, serta pembayaran dalam satu sistem yang mudah digunakan.</p><div className="mumix-hero-benefits"><span>Jadwal & fasilitas</span><span>Reservasi mandiri</span><span>Check-in QR</span></div>{trialOpen&&<Link className="button" href="/register">Coba gratis 30 hari</Link>}</div>
 <div className="booking-art" aria-label="Contoh tampilan reservasi"><div className="booking-orbit"/><div className="booking-preview"><div className="booking-preview-head"><span className="booking-icon"><Icon name="calendar"/></span><strong>Jadwal reservasi</strong><span className="booking-pill">Tersedia</span></div><div className="booking-days">{['Sen','Sel','Rab','Kam','Jum','Sab','Min'].map((d,i)=><div key={d}><small>{d}</small><span className={i===3?'booking-selected':''}>{10+i}</span></div>)}</div>{[['09.00','Studio A','Terisi'],['10.00','Studio A','Tersedia'],['11.00','Studio B','Tersedia']].map(([time,name,status],i)=><div className={'booking-slot slot-'+i} key={time}><strong>{time}</strong><span>{name}</span><small>{status}</small></div>)}<div className="booking-confirm"><Icon name="check"/> Reservasi terkonfirmasi</div></div></div></section>
 <section id="fitur"><div className="booking-heading" data-reveal><h2>Semua kebutuhan reservasi, satu sistem</h2><p>Untuk lapangan olahraga, studio dan layanan dengan satu fasilitas per reservasi.</p></div><div className="booking-grid mumix-feature-grid" data-reveal-group>{features.map(([icon,title,desc])=><article className="booking-card mumix-feature-card" key={title}><span className="booking-icon"><Icon name={icon}/></span><h3>{title}</h3><p>{desc}</p></article>)}</div></section>
 <section><div className="booking-heading" data-reveal><h2>Cara kerja</h2></div><div className="booking-grid mumix-feature-grid" data-reveal-group>{[['Pilih layanan','Pelanggan membuka tautan usaha dan memilih waktu yang tersedia.'],['Konfirmasi reservasi','Pemesanan diproses sesuai syarat pembayaran dan aturan konfirmasi layanan.'],['Check-in dan laporan','Operator menyelesaikan kunjungan dan pemilik memantau riwayat usaha.']].map(([title,desc],i)=><article className="booking-card booking-step mumix-feature-card" key={title}><span className="booking-icon"><Icon name={['calendar','wallet','check'][i]}/></span><h3>{title}</h3><p>{desc}</p></article>)}</div></section>
 <section id="paket" tabIndex={-1}><div className="booking-heading" data-reveal><h2>Paket langganan</h2><p>Satu cabang, seluruh fitur. Pilih masa langganan yang sesuai kebutuhan usaha.</p></div><SubscriptionPlans>{plans.map(p=>{
 const savings=savingsTenths(p.price,p.regular_price),monthly=monthlyEquivalent(p.price,p.duration_days);
 const price=money(p.price),reference=savings!==null?money(p.regular_price):null,savingLabel=savings!==null&&savings>0?(savings/10).toLocaleString("id-ID",{maximumFractionDigits:1}):null;
 const href=contact?contact+"?text="+encodeURIComponent(["Halo MUMIX, saya ingin memesan paket Mumix Reservasi.","Paket: "+p.name,"Durasi: "+p.duration_days+" hari","Harga: "+price,...(reference!==null?["Harga normal: "+reference,...(savingLabel?["Hemat: "+savingLabel+"%"]:[])]:[])].join("\n")):null;
 return <SubscriptionCard key={p.id} name={p.name} price={price} duration={p.duration_days+" hari"} reference={reference} savings={savingLabel} monthly={monthly!==null?money(monthly):null} featured={Boolean(p.featured)} description={p.description??null} href={href} details={packageDetails}/>;
 })}</SubscriptionPlans></section>
 <section id="faq"><div className="booking-heading" data-reveal><h2>Pertanyaan umum</h2></div><div className="booking-faq">{faqs.map(([q,a])=><details key={q} data-reveal><summary>{q}</summary><p>{a}</p></details>)}</div></section>
 <JsonLd data={softwareApplicationSchema({site,description:site.description,features:features.map(feature=>feature[1]),plans})}/>
 <EcosystemLinks current="booking" />
 <EcosystemFooter />
 </ScrollReveal>;
}
