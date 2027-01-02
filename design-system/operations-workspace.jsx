'use client';
import Link from 'next/link';
import {useEffect,useRef,useState} from 'react';
import {ActionForm,Edit,Table,PasswordForm,money,dateTime} from './operations-form';
export const t=(name,label,options={})=>({name,label,...options});
export const n=(name,label,options={})=>t(name,label,{type:'number',min:0,...options});
export const ref=(name,label,kind,options={})=>t(name,label,{type:'reference',kind,...options});
export const pick=(name,label,options,value)=>t(name,label,{type:'select',options,default:value??options[0][0]});
export const yn=(name,label,value)=>t(name,label,{type:'bool',default:value});
export const text=(name,label,options={})=>t(name,label,{type:'textarea',...options});
export const methods=[['cash','Tunai'],['bank','Transfer'],['qris','QRIS']];
export function Box({title,children}){return <section className="workspace-panel">{title&&<h2>{title}</h2>}{children}</section>;}
export function ActionPanel({title,children}){
 return <details className="mumix-context-action mumix-context-action-panel"><summary>{title}</summary>{children}</details>;
}
export function Operators({rows,entitled,title='Staf'}){
 return <><ActionPanel title={'Undang '+title.toLowerCase()}><ActionForm action="inviteOperator" keyed={false} disabled={!entitled} fields={[t('name','Nama'),t('username','Email',{type:'email',max:120})]} button="Kirim undangan"/></ActionPanel><Box title={title}><Table rows={rows} columns={[{key:'display_name',label:'Nama'},{key:'username',label:'Email'},{label:'Status',render:r=>r.active?r.email_verified_at?'Terverifikasi':r.password_setup_pending?'Menunggu pengaturan':'Belum terverifikasi':'Nonaktif'}]} actions={entitled?r=><div className="work-grid"><ActionForm action="manageOperator" keyed={false} values={{accountId:r.id,active:!r.active}} button={r.active?'Nonaktifkan':'Aktifkan'}/>{r.active&&r.password_setup_pending&&<ActionForm action="resendOperatorSetup" keyed={false} values={{accountId:r.id}} button="Kirim ulang undangan"/>}</div>:undefined}/></Box></>;
}
const rupiah=(v)=>money(v);
const customerStatus=(r,now)=>{
 const end=new Date(r.subscription_end).getTime();
 if(end===0)return ['Menunggu aktivasi','warning'];
 if(end<=now)return ['Kedaluwarsa','danger'];
 if(end<=now+7*86400000)return ['Segera berakhir','warning'];
 return ['Aktif',''];
};
export function AdminPanel({data,query='',page=1,view='summary',account='',status='',month=''}){
 const plans=data.plans??[],outlets=data.outlets??[],summary=data.summary,history=data.history,now=data.now;
 const planFields=r=>[t('name','Nama paket',{default:r?.name}),text('description','Deskripsi',{default:r?.description,optional:true,max:2000}),n('durationDays','Durasi (hari)',{min:1,maxValue:3660,default:r?.duration_days}),n('price','Harga jual (Rp)',{default:r?.price}),t('regularPrice','Harga normal (opsional)',{type:'nullableNumber',min:0,default:r?.regular_price??''}),yn('featured','Unggulan',Boolean(r?.featured)),yn('active','Aktif',r?.active??true)];
 const [planOpen,setPlanOpen]=useState(false);
 const planDialog=useRef(null);
 useEffect(()=>{
  const dialog=planDialog.current;
  if(!dialog)return;
  if(planOpen&&!dialog.open)dialog.showModal();
  if(!planOpen&&dialog.open)dialog.close();
 },[planOpen]);
 const activePeriod=month||history?.month||summary?.month||'';
 if(view==='summary'){
  const stats=[
   ['Total pelanggan',summary?.total??0,''],
   ['Langganan aktif',summary?.active??0,'aktif'],
   ['Uji coba aktif',data.signup?.activeTrials??0,'uji-coba'],
   ['Segera berakhir (7 hari)',summary?.expiring??0,'segera'],
   ['Menunggu aktivasi',summary?.pending??0,'menunggu'],
   ['Kedaluwarsa',summary?.expired??0,'kedaluwarsa'],
   ['Akun nonaktif',summary?.disabled??0,'nonaktif'],
   ['Paket aktif',summary?.plans??plans.filter(p=>p.active).length,'paket'],
  ];
  return <div className="ops-admin-stack">
   <div className="ops-admin-overview"><div className="ops-admin-stats">{stats.map(([label,value,target])=><Link key={label} className="workspace-panel ops-admin-stat" href={target==='paket'?'/dashboard?area=admin&view=plans':'/dashboard?area=admin&view=customers'+(target==='nonaktif'?'&account=nonaktif':target?'&status='+target:'')}><p className="muted">{label}</p><strong>{Number(value).toLocaleString('id-ID')}</strong></Link>)}</div>
   <section className="workspace-panel ops-admin-revenue"><p className="muted">Pendapatan langganan bulan ini</p><strong>{rupiah(summary?.revenue??'0')}</strong><small className="muted">Berdasarkan pembayaran manual tercatat pada bulan berjalan (WIB).</small><Link href={'/dashboard?area=admin&view=history&month='+(summary?.month??activePeriod)}>Lihat riwayat</Link></section>
   </div>
   <div><Link className="primary-link" href="/dashboard?area=admin&view=activate">+ Buat akun pelanggan</Link></div>
  </div>;
 }
 if(view==='activate'){
  return <Box title="Buat akun pelanggan"><ActionForm area="admin" action="createCustomer" keyed={false} fields={[t('name','Nama usaha'),t('slug','Slug',{max:63}),t('username','Email pemilik',{type:'email',max:120})]} button="Buat pelanggan dan kirim email"/></Box>;
 }
 if(view==='plans'){
  return <div className="ops-admin-stack">
   <div className="work-panel-title"><p className="muted">{plans.length} paket tersedia</p><button type="button" className="secondary" onClick={()=>setPlanOpen(true)}>+ Buat paket</button></div>
   {planOpen&&<dialog ref={planDialog} className="mumix-modal" onClose={()=>setPlanOpen(false)}>
    <div className="mumix-modal-heading"><h2>Buat paket</h2><button type="button" className="secondary" onClick={()=>setPlanOpen(false)}>Tutup</button></div>
    <div className="mumix-modal-body"><ActionForm area="admin" action="savePlan" keyed={false} fields={planFields(null)} button="Tambah paket"/></div>
   </dialog>}
   {plans.length?<div className="ops-admin-plans">{plans.map(p=><article className="workspace-panel" key={p.id}><div className="work-panel-title"><h2>{p.name}</h2><span className={'ops-badge '+(p.active?'':'neutral')}>{p.active?'Aktif':'Nonaktif'}</span></div><div className="ops-admin-price"><strong>{rupiah(p.price)}</strong>{p.regular_price!==null&&p.regular_price!==undefined&&<del className="muted">{rupiah(p.regular_price)}</del>}</div><p className="muted">{p.duration_days} hari{p.featured&&p.active?' · Unggulan':''}</p>{p.description&&<p className="ops-admin-description">{p.description}</p>}<Edit title="Edit paket"><ActionForm area="admin" action="savePlan" keyed={false} values={{id:p.id}} fields={planFields(p)}/></Edit></article>)}</div>:<Box title={null}><p className="muted">Belum ada paket. Buat paket pertama.</p></Box>}
  </div>;
 }
 if(view==='history'){
  const rows=history?.rows??[];
  const exportUrl='/api/admin/export?'+new URLSearchParams({month:activePeriod,q:query});
  return <div className="ops-admin-stack">
   <Box title={null}>
    <form method="get" action="/dashboard" className="ops-admin-filter">
     <input type="hidden" name="area" value="admin"/>
     <input type="hidden" name="view" value="history"/>
     <label>Periode pembayaran (WIB)<input type="month" name="month" defaultValue={activePeriod} required/></label>
     <label>Cari pelanggan<input name="q" defaultValue={query} maxLength={100}/></label>
     <button>Cari</button>
    </form>
    <div className="work-panel-title"><div><p className="muted">Total pendapatan periode</p><strong className="ops-admin-total">{rupiah(history?.total??'0')}</strong></div>{(history?.count??0)<=10000?<a className="primary-link" href={exportUrl}>Ekspor CSV</a>:<small className="muted">Ekspor dibatasi 10.000 baris. Persempit pencarian.</small>}</div>
   </Box>
   <Box title={null}>
    <Table rows={rows} columns={[{label:'Pelanggan / paket',render:r=><div><strong>{r.outlet_name} · {r.plan_name}</strong><br/><small className="muted">{r.outlet_slug}</small></div>},{label:'Dicatat (WIB)',render:r=>dateTime(r.created_at)},{label:'Masa berlaku (WIB)',render:r=>dateTime(r.starts_at)+' — '+dateTime(r.ends_at)},{label:'Nominal',render:r=><strong>{rupiah(r.price)}</strong>}]}/>
    <div className="work-toolbar"><span>Halaman {page}</span>{page>1&&<a href={'/dashboard?'+new URLSearchParams({area:'admin',view:'history',q:query,month:activePeriod,page:String(page-1)})}>Sebelumnya</a>}{history?.hasNext&&<a href={'/dashboard?'+new URLSearchParams({area:'admin',view:'history',q:query,month:activePeriod,page:String(page+1)})}>Berikutnya</a>}</div>
   </Box>
  </div>;
 }
 if(view==='monitoring'){
  const auditActions={
   PLAN_CREATED:'Paket dibuat',
   PLAN_UPDATED:'Paket diperbarui',
   CUSTOMER_CREATED:'Akun pelanggan dibuat',
   SUBSCRIPTION_ACTIVATED:'Langganan diaktifkan',
   SUBSCRIPTION_RENEWED:'Langganan diperpanjang',
   OUTLET_STATUS_CHANGED:'Status akun usaha diubah',
   OWNER_SETUP_QUEUED:'Email pengaturan kata sandi dikirim',
   OWNER_RESET_QUEUED:'Tautan reset kata sandi dikirim',
   OWNER_EMAIL_REQUEST:'Permintaan perubahan email dikirim',
   OWNER_EMAIL_RESEND:'Konfirmasi perubahan email dikirim ulang',
   OWNER_EMAIL_CANCEL:'Perubahan email dibatalkan',
  };
  const rows=data.monitoring?.rows??[];
  return <div className="ops-admin-stack">
   <Box title={null}>
    <form method="get" action="/dashboard" className="ops-admin-filter">
     <input type="hidden" name="area" value="admin"/>
     <input type="hidden" name="view" value="monitoring"/>
     <label>Cari aktivitas<input name="q" defaultValue={query} placeholder="Aksi, email admin, ID objek" maxLength={100}/></label>
     <button>Cari</button>
    </form>
   </Box>
   <Box title="Aktivitas platform">
    <Table rows={rows} columns={[
     {label:'Aktivitas',render:r=><strong>{auditActions[r.action]??r.action}</strong>},
     {label:'Admin',render:r=>r.actor_username??'—'},
     {label:'Waktu (WIB)',render:r=>dateTime(r.created_at)},
    ]}/>
    <div className="work-toolbar"><span>Halaman {page}</span>{page>1&&<a href={'/dashboard?'+new URLSearchParams({area:'admin',view:'monitoring',q:query,page:String(page-1)})}>Sebelumnya</a>}{data.monitoring?.hasNext&&<a href={'/dashboard?'+new URLSearchParams({area:'admin',view:'monitoring',q:query,page:String(page+1)})}>Berikutnya</a>}</div>
   </Box>
  </div>;
 }
 if(view==='settings'){
  return <Box title="Pendaftaran mandiri">
   <p>{data.signup.enabled?'Pendaftaran sedang dibuka.':'Pendaftaran sedang ditutup.'} {data.signup.trialCount} pelanggan pernah memulai uji coba.</p>
   <p>Uji coba berlaku 30 hari. Penonaktifan tidak mengubah akun yang sudah dibuat.</p>
   <ActionForm area="admin" action="changeSignupSetting" keyed={false} values={{enabled:!data.signup.enabled}} button={data.signup.enabled?'Tutup pendaftaran':'Buka pendaftaran'}/>
  </Box>;
 }
 return <Box title={null}>
  <form method="get" action="/dashboard" className="ops-admin-filter ops-admin-filter-customers">
   <input type="hidden" name="area" value="admin"/>
   <input type="hidden" name="view" value="customers"/>
   <label>Cari pelanggan<input name="q" defaultValue={query} placeholder="Nama, slug, email" maxLength={100}/></label>
   <label>Status akun<select name="account" defaultValue={account}><option value="">Semua akun</option><option value="aktif">Aktif</option><option value="nonaktif">Nonaktif</option></select></label>
   <label>Status langganan<select name="status" defaultValue={status}><option value="">Semua</option><option value="aktif">Aktif</option><option value="uji-coba">Uji coba aktif</option><option value="segera">Segera berakhir (7 hari)</option><option value="menunggu">Menunggu aktivasi</option><option value="kedaluwarsa">Kedaluwarsa</option></select></label>
   <button>Cari</button>
  </form>
  <Table rows={outlets} columns={[
   {label:'Outlet',render:r=><div><strong>{r.name}</strong><br/><small className="muted">{r.slug} · {r.username}</small></div>},
   {label:'Status akun',render:r=><span className={'ops-badge '+(r.enabled?'':'neutral')}>{r.enabled?'Aktif':'Nonaktif'}</span>},
   {label:'Paket terakhir',render:r=>r.is_trial?'Uji coba':r.last_plan??'—'},
   {label:'Status langganan',render:r=>{const [label,tone]=customerStatus(r,now);return <span className={'ops-badge '+tone}>{label}</span>;}},
   {label:'Masa berlaku (WIB)',render:r=>+new Date(r.subscription_end)===0?'—':dateTime(r.subscription_end)},
  ]} actions={r=><div className="work-grid"><Edit title="Kelola langganan">{r.enabled&&plans.some(p=>p.active)&&<ActionForm area="admin" action="grantSubscription" keyed="requestKey" values={{tenantId:r.id,expectedEnd:new Date(r.subscription_end).toISOString(),activate:+new Date(r.subscription_end)===0}} fields={[pick('planId','Paket',plans.filter(p=>p.active).map(p=>[p.id,p.name+' · '+rupiah(p.price)]))]} button={+new Date(r.subscription_end)===0?'Aktifkan':'Perpanjang'}/>}<ActionForm area="admin" action="manageCustomer" keyed={false} values={{tenantId:r.id,enabled:!r.enabled}} button={r.enabled?'Nonaktifkan usaha':'Aktifkan usaha'}/></Edit>{r.enabled&&<Edit title="Kelola akun"><ActionForm area="admin" action="sendCustomerRecovery" keyed={false} values={{tenantId:r.id,username:r.username,action:r.password_setup_pending?'resend_setup':'reset'}} button={r.password_setup_pending?'Kirim ulang pengaturan':'Kirim tautan reset'}/><ActionForm area="admin" action="changeCustomerEmail" keyed={false} values={{tenantId:r.id,username:r.username,action:'request'}} fields={[t('email','Email baru',{type:'email',max:120})]} button="Minta konfirmasi email"/>{r.emailChange?.status==='pending'&&<div className="work-grid"><p>Menunggu konfirmasi {r.emailChange.email}</p><ActionForm area="admin" action="changeCustomerEmail" keyed={false} values={{tenantId:r.id,username:r.username,action:'resend'}} button="Kirim ulang konfirmasi"/><ActionForm area="admin" action="changeCustomerEmail" keyed={false} values={{tenantId:r.id,username:r.username,action:'cancel'}} button="Batalkan perubahan"/></div>}{r.emailChange?.status==='expired'&&<ActionForm area="admin" action="changeCustomerEmail" keyed={false} values={{tenantId:r.id,username:r.username,action:'resend'}} button="Kirim ulang konfirmasi"/>}</Edit>}</div>}/>
  <div className="work-toolbar"><span>Halaman {page}</span>{page>1&&<a href={'/dashboard?'+new URLSearchParams({area:'admin',view:'customers',q:query,account,status,page:String(page-1)})}>Sebelumnya</a>}{data.hasNext&&<a href={'/dashboard?'+new URLSearchParams({area:'admin',view:'customers',q:query,account,status,page:String(page+1)})}>Berikutnya</a>}</div>
 </Box>;
}
