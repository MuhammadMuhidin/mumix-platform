import Link from "next/link";
import { ActionForm } from "../forms";
import DashboardShell from "../components/dashboard-shell";
import { AdminModal, SubscriptionAction } from "./admin-controls";
import {
  adminCustomers, adminMetrics, adminPlans, subscriptionChoices, adminHistory, adminAudit,
  accountFilters, subscriptionFilters, auditFilters,
} from "@/modules/customer-admin/read-model";
import { protectedPage } from "@/shared/page-auth";
import { config } from "@/shared/config";
import { formatMoney } from "@/modules/finance/input";
import { snapshotLabel } from "@/modules/report/labels";
import { Suspense, type ReactNode } from "react";
import PageSkeleton from "../components/page-skeleton";
import "./admin.css";

const tabs = {ringkasan:"Ringkasan",pelanggan:"Pelanggan",paket:"Paket Langganan",langganan:"Langganan",monitoring:"Monitoring",pengaturan:"Pengaturan"} as const;
type Tab=keyof typeof tabs;
const states:Record<string,string>={ACTIVE:"Aktif",SUSPENDED:"Ditangguhkan",PENDING:"Menunggu aktivasi",ENDING:"Segera berakhir",EXPIRED:"Kedaluwarsa",REVOKED:"Dicabut",CUSTOMER:"Pelanggan",PLAN:"Paket",SUBSCRIPTION:"Langganan",ADMIN:"Administrator"};
const actions:Record<string,string>={
  CUSTOMER_PASSWORD_CHANGED:"Kata sandi pelanggan diubah",CUSTOMER_CREATED:"Akun pelanggan dibuat",CUSTOMER_RESET:"Kredensial pelanggan direset",CUSTOMER_SUSPEND:"Akun pelanggan ditangguhkan",CUSTOMER_RESTORE:"Akun pelanggan dipulihkan",
  PLAN_CREATED:"Paket dibuat",PLAN_UPDATED:"Paket diperbarui",SUBSCRIPTION_ACTIVATE:"Langganan diaktifkan",SUBSCRIPTION_RENEW:"Langganan diperpanjang",SUBSCRIPTION_REVOKE:"Langganan dicabut",
  ADMIN_BOOTSTRAP:"Akun admin disiapkan",ADMIN_RESET:"Kredensial admin direset",ADMIN_PASSWORD_CHANGED:"Kata sandi admin diubah",
  ACTIVATE:"Aktivasi",RENEW:"Perpanjangan",REVOKE:"Pencabutan",
};
const icons:Record<string,string>={
  ringkasan:"M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  pelanggan:"M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M10 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M20 21v-2a4 4 0 0 0-3-4M17 3a4 4 0 0 1 0 8",
  paket:"M3 7l9-5 9 5v10l-9 5-9-5zM3 7l9 5 9-5M12 12v10M7.5 4.5l9 5",
  langganan:"M3 5h18v16H3zM7 2v6M17 2v6M3 10h18M8 15l3 3 5-5",
  monitoring:"M3 12h4l3-8 4 16 3-8h4",
  pengaturan:"M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10",
  ACTIVE:"M4 12l5 5L20 6",PENDING:"M12 7v5l4 2M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20",
  ENDING:"M12 7v5l4 2M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20",EXPIRED:"M6 6l12 12M18 6 6 18",
  SUSPENDED:"M8 5v14M16 5v14",REVOKED:"M5 5l14 14M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20",
};
function Icon({name}:{name:string}){return <svg className="cash-admin-icon" viewBox="0 0 24 24" aria-hidden="true"><path d={icons[name]??icons.monitoring}/></svg>}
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
  return <DashboardShell product="Cash" role="Administrator" navigation={<nav className="tabs cash-admin-nav" aria-label="Administrasi platform">{Object.entries(tabs).map(([key,label])=><Link key={key} href={href(key as Tab)} prefetch={false} aria-current={tab===key?"page":undefined}><Icon name={key}/>{label}</Link>)}</nav>} account={<><Link href="/admin/change-password">Ganti kata sandi</Link><ActionForm path="/api/auth/logout" label="Keluar" logout/></>}>
    <div className="cash-admin">
      <div className="page-heading"><h1>{tabs[tab]}</h1><p>{({ringkasan:"Pantau perkembangan bisnis Mumix Cash.",pelanggan:"Kelola akun dan akses pelanggan.",paket:"Kelola paket yang tampil di beranda.",langganan:"Kelola masa aktif layanan pelanggan.",monitoring:"Telusuri perubahan administrasi platform.",pengaturan:"Informasi dan keamanan platform."})[tab]}</p></div>
      <Suspense key={href(tab,{...query,page:String(page)})} fallback={<PageSkeleton variant={tab==="ringkasan"||tab==="paket"?"dashboard":tab==="pengaturan"?"form":"list"} compact/>}><AdminContent tab={tab} page={page} query={query}/></Suspense>
    </div>
  </DashboardShell>
}
async function AdminContent({tab,page,query}:{tab:Tab;page:number;query:Query}){
  if(tab==="ringkasan"){
    const metrics=await protectedPage(adminMetrics);
    return <>
      <div className="cash-admin-hero"><Icon name="langganan"/><div><span>Langganan aktif</span><strong>{metrics.active}</strong><p>{metrics.ending} langganan berakhir dalam 7 hari.</p></div><Link href={href("langganan",{status:"ENDING"})}>Lihat masa aktif →</Link></div>
      <SubscriptionMetrics metrics={metrics} all/>
      <section><h2>Pintasan</h2><div className="cash-admin-shortcuts">{(["pelanggan","langganan","paket"] as const).map(t=><Link href={href(t)} key={t}><Icon name={t}/>{tabs[t]}</Link>)}</div></section>
    </>
  }
  if(tab==="pengaturan"){
    await protectedPage(adminMetrics);
    return <div className="cash-admin-settings">
      <section><Icon name="langganan"/><div><h2>Pemesanan langganan</h2><p>WhatsApp: {config().WHATSAPP_NUMBER??"Belum dikonfigurasi"}</p><small>Hanya baca · diatur melalui konfigurasi server.</small></div></section>
      <section><Icon name="pengaturan"/><div><h2>Keamanan akun</h2><p>Ubah kata sandi administrator.</p><Link className="button secondary" href="/admin/change-password">Ubah kata sandi</Link></div></section>
      <section><Icon name="ringkasan"/><div><h2>Informasi platform</h2><p>MUMIX Cash · Administrasi platform</p><small>Zona waktu: Asia/Jakarta (WIB)</small></div></section>
    </div>
  }
  if(tab==="paket"){
    const result=await protectedPage(token=>adminPlans(token,page,query.availability));
    return <><div className="cash-admin-toolbar"><h2>Daftar paket</h2><AdminModal label="+ Paket" title="Paket baru"><ActionForm path="/api/admin/plans" label="Simpan paket" fields={planFields()} resetOnSuccess successMessage="Paket berhasil dibuat."/></AdminModal></div>
      <nav className="cash-admin-chips" aria-label="Filter ketersediaan paket">{[{value:"",label:"Semua"},{value:"available",label:"Tersedia"},{value:"archived",label:"Diarsipkan"}].map(f=><Link key={f.value} href={href(tab,{availability:f.value})} aria-current={(query.availability??"")===f.value?"page":undefined}>{f.label}</Link>)}</nav>
      {!result.rows.length&&<Empty>Belum ada paket pada halaman ini. Tambahkan paket untuk memulai.</Empty>}
      <div className="cash-admin-cards">{result.rows.map(p=><article className="cash-admin-card" key={p.id}><div className="cash-admin-toolbar"><h3>{p.name}</h3><Status value={p.available?"ACTIVE":"SUSPENDED"} label={p.available?"Tersedia":"Diarsipkan"}/></div><p className="cash-admin-price"><strong>{formatMoney(p.price)}</strong> / {p.days} hari</p>{p.description&&<p>{p.description}</p>}<div className="cash-admin-card-actions"><AdminModal label="Edit paket" title={"Edit "+p.name} secondary><ActionForm path="/api/admin/plans" label="Perbarui paket" fixed={{id:p.id}} fields={planFields(p)} successMessage="Paket berhasil diperbarui."/></AdminModal></div></article>)}</div>
      <Pagination tab={tab} query={{availability:query.availability}} page={page} hasNext={result.hasNext} count={result.rows.length}/>
    </>
  }
  if(tab==="monitoring"){
    const result=await protectedPage(token=>adminAudit(token,{page,query:query.q??"",category:query.category??"",from:query.from??"",to:query.to??""}));
    return <><FilterBar key={href(tab,query)} tab={tab} query={query}/><section><h2>Aktivitas platform</h2>{!result.rows.length?<Empty>Belum ada aktivitas yang cocok dengan filter.</Empty>:<ol className="cash-admin-timeline">{result.rows.map(e=><li key={e.id}><Icon name={e.action.startsWith("PLAN_")?"paket":e.action.startsWith("SUBSCRIPTION_")?"langganan":e.action.startsWith("CUSTOMER_")?"pelanggan":"pengaturan"}/><div><strong>{actions[e.action]??"Perubahan platform"}</strong><p>{e.resource}</p><small>{date(e.createdAt)} · {e.actor}</small></div></li>)}</ol>}<Pagination tab={tab} query={query} page={page} hasNext={result.hasNext} count={result.rows.length}/></section></>
  }
  if(tab==="langganan"&&query.history){
    const result=await protectedPage(token=>adminHistory(token,query.history!,page));
    return <section><div className="cash-admin-toolbar"><h2>Riwayat langganan</h2><Link className="button secondary" href={href(tab,{...query,history:undefined})}>Kembali</Link></div>
      {result.customer?<p>{result.customer.email}</p>:<Empty>Pelanggan tidak ditemukan.</Empty>}
      {result.customer&&(!result.rows.length?<Empty>Belum ada riwayat langganan.</Empty>:<ol className="cash-admin-timeline">{result.rows.map(e=><li key={e.id}><Icon name="langganan"/><div><strong>{actions[e.action]??e.action}</strong><p>{e.name??"—"}{e.price?" · "+formatMoney(e.price):""}{e.days?" · "+e.days+" hari":""}</p><p>Masa aktif: {date(e.startsAt)} – {date(e.endsAt)}</p><small>{date(e.createdAt)} · {e.actor}</small></div></li>)}</ol>)}
      <Pagination tab={tab} query={query} page={page} count={result.rows.length} hasNext={result.hasNext}/></section>
  }
  const result=await protectedPage(token=>adminCustomers(token,{page,query:query.q??"",account:query.account,subscription:query.status}));
  const subscriptions=tab==="langganan";
  const choices=subscriptions?await protectedPage(subscriptionChoices):[];
  const metrics=subscriptions?await protectedPage(adminMetrics):null;
  const now=new Date();
  return <>
    {metrics&&<SubscriptionMetrics metrics={metrics}/>}
    <div className="cash-admin-toolbar"><h2>{subscriptions?"Masa aktif pelanggan":"Daftar pelanggan"}</h2>{!subscriptions&&<AdminModal label="+ Pelanggan" title="Buat akun pelanggan"><ActionForm path="/api/admin/customers" label="Buat pelanggan" fields={[{name:"email",label:"Email pelanggan",type:"email"}]} resetOnSuccess successMessage="Pelanggan berhasil dibuat."/></AdminModal>}</div>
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
          {subscriptions?<>{c.status==="ACTIVE"&&choices.length>0&&<AdminModal label={["PENDING","REVOKED"].includes(c.entitlement)?"Aktifkan":"Perpanjang"} title={"Langganan "+c.email}><SubscriptionAction customerId={c.id} email={c.email} entitlement={c.entitlement} endsAt={c.endsAt?.toISOString()??null} asOf={now.toISOString()} choices={choices}/></AdminModal>}
            <Link className="button secondary" href={href(tab,{...query,history:c.id})}>Riwayat</Link>
            {["ACTIVE","EXPIRED"].includes(c.entitlement)&&<AdminModal label="Kelola akses" title="Cabut langganan" secondary><p>{c.email}</p><ActionForm path="/api/admin/subscriptions" label="Cabut langganan" fixed={{customerId:c.id,action:"REVOKE"}} danger confirmText="Akses kas dan portal publik pelanggan akan ditutup." successMessage="Langganan berhasil dicabut."/></AdminModal>}</>:<AdminModal label="Lihat detail pelanggan" title={c.email} secondary>
              <dl className="cash-admin-data"><div><dt>Status akun</dt><dd><Status value={c.status}/></dd></div><div><dt>Langganan</dt><dd><Status value={c.entitlement}/></dd></div><div><dt>Paket</dt><dd>{c.planName??"—"}</dd></div><div><dt>Masa aktif hingga</dt><dd>{date(c.endsAt)}</dd></div></dl>
              <div className="cash-admin-detail-actions">{c.status==="ACTIVE"&&<ActionForm path="/api/admin/accounts" label="Reset kata sandi" fixed={{customerId:c.id,action:"RESET"}} danger confirmText="Semua sesi aktif akan dicabut dan kata sandi sementara baru diterbitkan."/>}
                <ActionForm path="/api/admin/accounts" label={c.status==="ACTIVE"?"Tangguhkan akun":"Pulihkan akun"} danger={c.status==="ACTIVE"} fixed={{customerId:c.id,action:c.status==="ACTIVE"?"SUSPEND":"RESTORE"}} confirmText={c.status==="ACTIVE"?"Sesi pelanggan akan dicabut dan portal publik akan ditutup.":"Pelanggan dapat masuk kembali. Portal mengikuti masa aktif langganan."} successMessage={c.status==="ACTIVE"?"Akun berhasil ditangguhkan.":"Akun berhasil dipulihkan."}/>
                <Link className="button secondary" href={href("langganan",{q:c.email})}>Kelola langganan</Link>
              </div></AdminModal>}
        </div>
      </article>
    })}</div>
    <Pagination tab={tab} query={query} page={page} count={result.rows.length} hasNext={result.hasNext}/>
  </>
}
