import Link from "next/link";
import { ActionForm } from "../forms";
import {CashAdminWorkspace,tabs,Icon,type Tab} from "./workspace";
import { AdminModal, SubscriptionAction } from "./admin-controls";
import {
  adminCustomers, adminMetrics, adminPlans, subscriptionChoices, adminHistory, adminAudit,
  accountFilters, subscriptionFilters, auditFilters,
} from "@/modules/customer-admin/read-model";
import { protectedPage } from "@/shared/page-auth";
import { config } from "@/shared/config";
import { formatMoney } from "@/modules/finance/input";
import { snapshotLabel } from "@/modules/report/labels";
import { AdminRefresh } from "../components/admin-refresh";
import { deliveryStatusLabels, passwordStatusLabel, canResendReset, pendingDelivery, emailChangeStatusLabels } from '@/shared/password-email/recovery.mjs';
import { Suspense, type ReactNode } from "react";
import PageSkeleton from "../components/page-skeleton";
import "./admin.css";


const states:Record<string,string>={ACTIVE:"Aktif",SUSPENDED:"Ditangguhkan",PENDING:"Menunggu aktivasi",ENDING:"Segera berakhir",EXPIRED:"Kedaluwarsa",REVOKED:"Dicabut",CUSTOMER:"Pelanggan",PLAN:"Paket",SUBSCRIPTION:"Langganan",ADMIN:"Administrator"};
const actions:Record<string,string>={
  CUSTOMER_PASSWORD_CHANGED:"Kata sandi pelanggan diubah",CUSTOMER_CREATED:"Akun pelanggan dibuat",CUSTOMER_RESET:"Kredensial pelanggan direset",CUSTOMER_SUSPEND:"Akun pelanggan ditangguhkan",CUSTOMER_RESTORE:"Akun pelanggan dipulihkan",
  CUSTOMER_EMAIL_CHANGED:"Email pelanggan diubah",CUSTOMER_EMAIL_REQUEST:"Perubahan email diminta",CUSTOMER_EMAIL_CONFIRMED:"Email baru dikonfirmasi",CUSTOMER_EMAIL_RESEND:"Konfirmasi email dikirim ulang",CUSTOMER_EMAIL_CANCEL:"Perubahan email dibatalkan",CUSTOMER_PASSWORD_RECOVERED:"Kata sandi pelanggan diubah melalui email",CUSTOMER_RESET_EMAIL_QUEUED:"Email reset dimasukkan ke antrean",CUSTOMER_RESEND_SETUP:"Email pengaturan dimasukkan kembali ke antrean",CUSTOMER_RESEND_RESET:"Email reset dimasukkan kembali ke antrean",
  PLAN_CREATED:"Paket dibuat",PLAN_UPDATED:"Paket diperbarui",SUBSCRIPTION_ACTIVATE:"Langganan diaktifkan",SUBSCRIPTION_RENEW:"Langganan diperpanjang",SUBSCRIPTION_REVOKE:"Langganan dicabut",
  ADMIN_BOOTSTRAP:"Akun admin disiapkan",ADMIN_RESET:"Kredensial admin direset",ADMIN_PASSWORD_CHANGED:"Kata sandi admin diubah",
  ACTIVATE:"Aktivasi",RENEW:"Perpanjangan",REVOKE:"Pencabutan",
};

const planFields=(plan?:{name:string;days:number;price:string;description:string;available:boolean})=>[
  {name:"name",label:"Nama paket",value:plan?.name},
  {name:"days",label:"Durasi (hari)",type:"number" as const,value:plan?.days.toString()},
  {name:"price",label:"Harga (rupiah)",value:plan?.price},
  {name:"description",label:"Deskripsi paket (opsional, tampil di beranda)",type:"textarea" as const,value:plan?.description,optional:true,maxLength:200},
  {name:"available",label:"Ketersediaan",type:"boolean" as const,value:String(plan?.available??true),options:[{value:"true",label:"Tersedia"},{value:"false",label:"Diarsipkan"}]},
];
type Query={availability?:string;q?:string;status?:string;account?:string;from?:string;to?:string;category?:string;history?:string;page?:string};
function href(tab:Tab,query:Query={}){
  const p=new URLSearchParams();
  if(tab!=="ringkasan")p.set("bagian",tab);
  for(const [key,value] of Object.entries(query))if(value&&!(key==="page"&&value==="1"))p.set(key,value);
  return "/admin"+(p.size?"?"+p.toString():"");
}
function date(value:Date|string|null){return value?snapshotLabel(new Date(value),"Asia/Jakarta")+" WIB":"—"}
function validDate(s:string){if(!/^\d{4}-\d{2}-\d{2}$/.test(s)||s.startsWith("0000"))return "";const d=new Date(s+"T00:00:00Z");return Number.isFinite(+d)&&d.toISOString().slice(0,10)===s?s:""}
function Status({value,label}:{value:string;label?:string}){return <span className="cash-admin-status" data-status={value}>{label??states[value]??value}</span>}
function Empty({children}:{children:ReactNode}){return <div className="cash-admin-empty"><Icon name="paket"/><p>{children}</p></div>}
function Pagination({tab,query,page,hasNext,count}:{tab:Tab;query:Query;page:number;hasNext:boolean;count:number}){
  return <nav className="cash-admin-pagination" aria-label="Halaman hasil">
    <span>Menampilkan {count} data · Halaman {page}</span><div className="actions">
      {page>1&&<Link className="button secondary" href={href(tab,{...query,page:String(page-1)})}>Sebelumnya</Link>}
      {hasNext&&<Link className="button secondary" href={href(tab,{...query,page:String(page+1)})}>Berikutnya</Link>}
    </div></nav>
}
function Metric({label,value,link,icon}:{label:string;value:number;link:string;icon:string}){
  return <Link className="cash-admin-metric" href={link} data-status={icon}><Icon name={icon}/><span>{label}</span><strong>{value}</strong></Link>
}
function SubscriptionMetrics({metrics,all=false}:{metrics:Awaited<ReturnType<typeof adminMetrics>>;all?:boolean}){
  const items=[
    {label:"Langganan aktif",value:metrics.active,icon:"ACTIVE",link:href("langganan",{status:"ACTIVE"})},
    {label:"Menunggu aktivasi",value:metrics.pending,icon:"PENDING",link:href("langganan",{status:"PENDING"})},
    {label:"Segera berakhir",value:metrics.ending,icon:"ENDING",link:href("langganan",{status:"ENDING"})},
    {label:"Kedaluwarsa",value:metrics.expired,icon:"EXPIRED",link:href("langganan",{status:"EXPIRED"})},
  ];
  if(all){items.unshift({label:"Total pelanggan",value:metrics.customers,icon:"pelanggan",link:href("pelanggan")});items.push({label:"Akun ditangguhkan",value:metrics.suspended,icon:"SUSPENDED",link:href("pelanggan",{account:"SUSPENDED"})},{label:"Paket tersedia",value:metrics.plans,icon:"paket",link:href("paket",{availability:"available"})})}
  return <div className="cash-admin-metrics">{items.map(item=><Metric key={item.label} {...item}/>)}</div>
}
function FilterBar({tab,query}:{tab:Tab;query:Query}){
  const monitoring=tab==="monitoring";
  return <form className="cash-admin-filter" method="get" action="/admin">
    <input type="hidden" name="bagian" value={tab}/>
    <label>Pencarian<input name="q" type="search" maxLength={254} placeholder={monitoring?"Cari admin, objek, aktivitas…":"Cari email pelanggan…"} defaultValue={query.q}/></label>
    {monitoring?<><label>Kategori<select name="category" defaultValue={query.category??""}><option value="">Semua aktivitas</option>{auditFilters.map(s=><option key={s} value={s}>{states[s]}</option>)}</select></label><label>Dari tanggal<input type="date" name="from" defaultValue={query.from}/></label><label>Sampai tanggal<input type="date" name="to" defaultValue={query.to}/></label></>:<>
      <label>Status akun<select name="account" defaultValue={query.account??""}><option value="">Semua akun</option>{accountFilters.map(s=><option key={s} value={s}>{states[s]}</option>)}</select></label>
      <label>Status langganan<select name="status" defaultValue={query.status??""}><option value="">Semua langganan</option>{subscriptionFilters.map(s=><option key={s} value={s}>{states[s]}</option>)}</select></label>
    </>}
    <div className="actions"><button>Filter</button><Link className="button secondary" href={href(tab)}>Reset</Link></div>
  </form>
}

export default async function Admin({searchParams}:PageProps<"/admin">){
  const params=await searchParams;
  const get=(key:string)=>typeof params[key]==="string"?params[key] as string:"";
  const selected=get("bagian");
  const tab:Tab=Object.hasOwn(tabs,selected)?selected as Tab:"ringkasan";
  const page=Math.floor(Math.min(100000,Math.max(1,Number(get("page"))||1)));
  const query:Query={availability:["available","archived"].includes(get("availability"))?get("availability"):undefined,q:get("q").trim().slice(0,254),account:accountFilters.find(x=>x===get("account")),status:subscriptionFilters.find(x=>x===get("status")),category:auditFilters.find(x=>x===get("category")),from:validDate(get("from")),to:validDate(get("to")),history:/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(get("history"))?get("history"):undefined};
  return <CashAdminWorkspace current={tab}>
    <div className="cash-admin">
      <div className="page-heading"><h1>{tabs[tab]}</h1><p>{({ringkasan:"Pantau perkembangan bisnis Mumix Cash.",pelanggan:"Kelola akun dan akses pelanggan.",paket:"Kelola paket yang tampil di beranda.",langganan:"Kelola masa aktif layanan pelanggan.",monitoring:"Telusuri perubahan administrasi platform.",pengaturan:"Informasi dan keamanan platform."})[tab]}</p></div>
      <Suspense key={href(tab,{...query,page:String(page)})} fallback={<PageSkeleton variant={tab==="ringkasan"||tab==="paket"?"dashboard":tab==="pengaturan"?"form":"list"} compact/>}><AdminContent tab={tab} page={page} query={query}/></Suspense>
    </div>
  </CashAdminWorkspace>
}
async function AdminContent({tab,page,query}:{tab:Tab;page:number;query:Query}){
  if(tab==="ringkasan"){
    const metrics=await protectedPage("admin", adminMetrics);
    return <>
      <div className="cash-admin-hero"><Icon name="langganan"/><div><span>Langganan aktif</span><strong>{metrics.active}</strong><p>{metrics.ending} langganan berakhir dalam 7 hari.</p></div><Link href={href("langganan",{status:"ENDING"})}>Lihat masa aktif →</Link></div>
      <SubscriptionMetrics metrics={metrics} all/>
      <section><h2>Pintasan</h2><div className="cash-admin-shortcuts">{(["pelanggan","langganan","paket"] as const).map(t=><Link href={href(t)} key={t}><Icon name={t}/>{tabs[t]}</Link>)}</div></section>
    </>
  }
  if(tab==="pengaturan"){
    await protectedPage("admin", adminMetrics);
    return <div className="cash-admin-settings">
      <section><Icon name="langganan"/><div><h2>Pemesanan langganan</h2><p>WhatsApp: {config().WHATSAPP_NUMBER??"Belum dikonfigurasi"}</p><small>Hanya baca · diatur melalui konfigurasi server.</small></div></section>
      <section><Icon name="pengaturan"/><div><h2>Keamanan akun</h2><p>Ubah kata sandi administrator.</p><Link className="button secondary" href="/admin/change-password">Ubah kata sandi</Link></div></section>
      <section><Icon name="ringkasan"/><div><h2>Informasi platform</h2><p>MUMIX Cash · Administrasi platform</p><small>Zona waktu: Asia/Jakarta (WIB)</small></div></section>
    </div>
  }
  if(tab==="paket"){
    const result=await protectedPage("admin", token=>adminPlans(token,page,query.availability));
    return <><div className="cash-admin-toolbar"><h2>Daftar paket</h2><AdminModal label="+ Paket" title="Paket baru"><ActionForm path="/api/admin/plans" label="Simpan paket" fields={planFields()} resetOnSuccess successMessage="Paket berhasil dibuat."/></AdminModal></div>
      <nav className="cash-admin-chips" aria-label="Filter ketersediaan paket">{[{value:"",label:"Semua"},{value:"available",label:"Tersedia"},{value:"archived",label:"Diarsipkan"}].map(f=><Link key={f.value} href={href(tab,{availability:f.value})} aria-current={(query.availability??"")===f.value?"page":undefined}>{f.label}</Link>)}</nav>
      {!result.rows.length&&<Empty>Belum ada paket pada halaman ini. Tambahkan paket untuk memulai.</Empty>}
      <div className="cash-admin-cards">{result.rows.map(p=><article className="cash-admin-card" key={p.id}><div className="cash-admin-toolbar"><h3>{p.name}</h3><Status value={p.available?"ACTIVE":"SUSPENDED"} label={p.available?"Tersedia":"Diarsipkan"}/></div><p className="cash-admin-price"><strong>{formatMoney(p.price)}</strong> / {p.days} hari</p>{p.description&&<p>{p.description}</p>}<div className="cash-admin-card-actions"><AdminModal label="Edit paket" title={"Edit "+p.name} secondary><ActionForm path="/api/admin/plans" label="Perbarui paket" fixed={{id:p.id}} fields={planFields(p)} successMessage="Paket berhasil diperbarui."/></AdminModal></div></article>)}</div>
      <Pagination tab={tab} query={{availability:query.availability}} page={page} hasNext={result.hasNext} count={result.rows.length}/>
    </>
  }
  if(tab==="monitoring"){
    const result=await protectedPage("admin", token=>adminAudit(token,{page,query:query.q??"",category:query.category??"",from:query.from??"",to:query.to??""}));
    return <><FilterBar key={href(tab,query)} tab={tab} query={query}/><section><h2>Aktivitas platform</h2>{!result.rows.length?<Empty>Belum ada aktivitas yang cocok dengan filter.</Empty>:<ol className="cash-admin-timeline">{result.rows.map(e=><li key={e.id}><Icon name={e.action.startsWith("PLAN_")?"paket":e.action.startsWith("SUBSCRIPTION_")?"langganan":e.action.startsWith("CUSTOMER_")?"pelanggan":"pengaturan"}/><div><strong>{actions[e.action]??"Perubahan platform"}</strong><p>{e.resource}</p><small>{date(e.createdAt)} · {e.actor}</small></div></li>)}</ol>}<Pagination tab={tab} query={query} page={page} hasNext={result.hasNext} count={result.rows.length}/></section></>
  }
  if(tab==="langganan"&&query.history){
    const result=await protectedPage("admin", token=>adminHistory(token,query.history!,page));
    return <section><div className="cash-admin-toolbar"><h2>Riwayat langganan</h2><Link className="button secondary" href={href(tab,{...query,history:undefined})}>Kembali</Link></div>
      {result.customer?<p>{result.customer.email}</p>:<Empty>Pelanggan tidak ditemukan.</Empty>}
      {result.customer&&(!result.rows.length?<Empty>Belum ada riwayat langganan.</Empty>:<ol className="cash-admin-timeline">{result.rows.map(e=><li key={e.id}><Icon name="langganan"/><div><strong>{actions[e.action]??e.action}</strong><p>{e.name??"—"}{e.price?" · "+formatMoney(e.price):""}{e.days?" · "+e.days+" hari":""}</p><p>Masa aktif: {date(e.startsAt)} – {date(e.endsAt)}</p><small>{date(e.createdAt)} · {e.actor}</small></div></li>)}</ol>)}
      <Pagination tab={tab} query={query} page={page} count={result.rows.length} hasNext={result.hasNext}/></section>
  }
  const result=await protectedPage("admin", token=>adminCustomers(token,{page,query:query.q??"",account:query.account,subscription:query.status}));
  const subscriptions=tab==="langganan";
  const choices=subscriptions?await protectedPage("admin", subscriptionChoices):[];
  const metrics=subscriptions?await protectedPage("admin", adminMetrics):null;
  const now=new Date();
  return <>
    {!subscriptions&&<AdminRefresh interval={5000} polling={result.rows.some(c=>c.emailChange?.status==="pending"||pendingDelivery(c.delivery))}/>}
    {metrics&&<SubscriptionMetrics metrics={metrics}/>}
    <div className="cash-admin-toolbar"><h2>{subscriptions?"Masa aktif pelanggan":"Daftar pelanggan"}</h2>{!subscriptions&&<AdminModal label="+ Pelanggan" title="Buat akun pelanggan"><ActionForm path="/api/admin/customers" label="Buat pelanggan" fields={[{name:"email",label:"Email pelanggan",type:"email",maxLength:254}]} resetOnSuccess successMessage="Pelanggan dibuat. Email pengaturan kata sandi masuk antrean."/></AdminModal>}</div>
    <FilterBar key={href(tab,query)} tab={tab} query={query}/>
    {subscriptions&&!choices.length&&<p className="notice">Tambahkan paket yang tersedia untuk mengaktifkan langganan. <Link href={href("paket")}>Buka paket</Link></p>}
    {!result.rows.length&&<Empty>Tidak ada pelanggan yang sesuai. Ubah filter atau tambahkan pelanggan baru.</Empty>}
    <div className="cash-admin-cards">{result.rows.map(c=>{
      const active=c.entitlement==="ACTIVE";
      const remaining=active&&c.endsAt?Math.max(0,Math.ceil((+c.endsAt-+now)/86400000)):0;
      const progress=c.days?Math.min(100,Math.max(0,remaining/c.days*100)):0;
      return <article className="cash-admin-card" key={c.id}>
        <div className="cash-admin-person"><Icon name="pelanggan"/><div><h3>{c.email}</h3><small>Terdaftar {date(c.createdAt)}</small></div></div>
        <dl className="cash-admin-data"><div><dt>Status akun</dt><dd><Status value={c.status}/></dd></div><div><dt>Status langganan</dt><dd><Status value={c.entitlement}/>{c.ending&&<Status value="ENDING"/>}</dd></div><div><dt>Paket</dt><dd>{c.planName??"Belum ada paket"}</dd></div>{subscriptions&&<div><dt>Mulai</dt><dd>{date(c.startsAt)}</dd></div>}<div><dt>Masa aktif hingga</dt><dd>{date(c.endsAt)}</dd></div>{subscriptions&&active&&<div><dt>Sisa masa aktif</dt><dd>{remaining} hari</dd></div>}</dl>
        {subscriptions&&active&&<progress className="cash-admin-progress" value={progress} max={100} aria-label="Sisa masa aktif"/>}
        <div className="cash-admin-card-actions">
          {subscriptions?<>{c.status==="ACTIVE"&&choices.length>0&&<AdminModal label={["PENDING","REVOKED"].includes(c.entitlement)?"Aktifkan":c.entitlement==="EXPIRED"?"Aktifkan kembali":"Perpanjang"} title={"Langganan "+c.email}><SubscriptionAction customerId={c.id} email={c.email} entitlement={c.entitlement} endsAt={c.endsAt?.toISOString()??null} asOf={now.toISOString()} choices={choices}/></AdminModal>}
            <Link className="button secondary" href={href(tab,{...query,history:c.id})}>Riwayat</Link>
            {["ACTIVE","EXPIRED"].includes(c.entitlement)&&<AdminModal label="Kelola akses" title="Cabut langganan" secondary><p>{c.email}</p><ActionForm path="/api/admin/subscriptions" label="Cabut langganan" fixed={{customerId:c.id,action:"REVOKE"}} danger confirmText="Akses kas dan portal publik pelanggan akan ditutup." successMessage="Langganan berhasil dicabut."/></AdminModal>}</>:<AdminModal label="Lihat detail pelanggan" title={c.email} secondary accountRefresh>
              <dl className="cash-admin-data"><div><dt>Status akun</dt><dd><Status value={c.status}/></dd></div><div><dt>Langganan</dt><dd><Status value={c.entitlement}/></dd></div><div><dt>Paket</dt><dd>{c.planName??"—"}</dd></div><div><dt>Masa aktif hingga</dt><dd>{date(c.endsAt)}</dd></div></dl>
              <p aria-live="polite">Verifikasi email: {c.emailVerified?"Terverifikasi":"Belum terverifikasi"}</p>
              {c.emailChange&&<p>Perubahan email: {emailChangeStatusLabels[c.emailChange.status]}{c.emailChange.status==="pending"&&<> · {c.emailChange.email} · {deliveryStatusLabels[c.emailChange.smtpStatus]}</>}</p>}
              <p aria-live="polite">Kata sandi: {passwordStatusLabel(c.delivery, c.setupPending, c.passwordUpdated)}</p>
               {c.delivery && !['completed', 'expired'].includes(c.delivery.status) && <p>Pengiriman email kata sandi: {deliveryStatusLabels[c.delivery.smtpStatus]}</p>}
              <div className="cash-admin-detail-actions">
                {c.status === 'ACTIVE' && c.emailChange?.status !== 'pending' && <ActionForm inlineConfirmation path="/api/admin/accounts"
                   label="Ubah email pelanggan" fixed={{customerId:c.id,action:'CHANGE_EMAIL',previousEmail:c.email}}
                   fields={[{name:"email",label:"Email baru",type:"email",autoComplete:"email",maxLength:254}]}
                   confirmText="Kirim konfirmasi ke email baru? Email saat ini tetap berlaku hingga pelanggan mengonfirmasi."
                   successMessage="Konfirmasi perubahan email masuk antrean." />}
                 {c.status==="ACTIVE"&&c.emailChange&&(c.emailChange.status==="pending"||c.emailChange.status==="expired")&&<ActionForm inlineConfirmation path="/api/admin/accounts"
                  label="Kirim ulang konfirmasi email" fixed={{customerId:c.id,action:"RESEND_EMAIL"}}
                  confirmText={`Kirim konfirmasi baru ke ${c.emailChange.email}? Tautan sebelumnya akan dibatalkan.`}
                  successMessage="Konfirmasi perubahan email masuk antrean." />}
                 {c.status==="ACTIVE"&&c.emailChange?.status==="pending"&&<ActionForm inlineConfirmation path="/api/admin/accounts"
                  label="Batalkan perubahan email" fixed={{customerId:c.id,action:"CANCEL_EMAIL"}}
                  confirmText="Batalkan permintaan perubahan email?" successMessage="Perubahan email dibatalkan." />}
                 {c.status === 'ACTIVE' && c.setupPending && <ActionForm inlineConfirmation path="/api/admin/accounts"
                  label="Kirim ulang email pengaturan kata sandi" fixed={{customerId:c.id,action:'RESEND_SETUP'}}
                  confirmText={`Kirim tautan pengaturan baru ke ${c.email}? Tautan sebelumnya akan dibatalkan.`}
                  successMessage={`Email ke ${c.email} masuk antrean.`} />}
                {c.status === 'ACTIVE' && !c.setupPending && <ActionForm inlineConfirmation path="/api/admin/accounts"
                  label="Reset kata sandi" fixed={{customerId:c.id,action:'RESET'}}
                  confirmText={`Kirim tautan reset ke ${c.email}? Sesi pelanggan berakhir setelah kata sandi baru disimpan.`}
                  successMessage={`Email ke ${c.email} masuk antrean.`} />}
                {c.status === 'ACTIVE' && !c.setupPending && canResendReset(c.delivery) && <ActionForm inlineConfirmation path="/api/admin/accounts"
                  label="Kirim ulang email reset kata sandi" fixed={{customerId:c.id,action:'RESEND_RESET'}}
                  confirmText={`Kirim tautan reset baru ke ${c.email}? Tautan sebelumnya akan dibatalkan.`}
                  successMessage={`Email ke ${c.email} masuk antrean.`} />}
                <ActionForm inlineConfirmation path="/api/admin/accounts" label={c.status==="ACTIVE"?"Tangguhkan akun":"Pulihkan akun"} danger={c.status==="ACTIVE"} fixed={{customerId:c.id,action:c.status==="ACTIVE"?"SUSPEND":"RESTORE"}} confirmText={c.status==="ACTIVE"?"Sesi pelanggan akan dicabut dan portal publik akan ditutup.":"Pelanggan dapat masuk kembali. Portal mengikuti masa aktif langganan."} successMessage={c.status==="ACTIVE"?"Akun berhasil ditangguhkan.":"Akun berhasil dipulihkan."}/>
                <Link className="button secondary" href={href("langganan",{q:c.email})}>Kelola langganan</Link>
              </div></AdminModal>}
        </div>
      </article>
    })}</div>
    <Pagination tab={tab} query={query} page={page} count={result.rows.length} hasNext={result.hasNext}/>
  </>
}
