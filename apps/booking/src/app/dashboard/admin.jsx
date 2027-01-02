'use client';
import EmailVerificationStatus from "../components/email-verification-status";
import {friendlyError,mutationError,responseJson} from '../../domain/visible-polling.mjs';
import PageSkeleton from '../components/page-skeleton';
import SubscriptionHistory from './subscription-history';
import {Modal,Empty,Notice,Status,Stats,ConfirmDialog,Confirmation} from './work-ui';
import {useEffect,useRef,useState} from 'react';
import {savingsTenths} from '../../domain/plan-pricing.mjs';
import {subscriptionPreview,formatSubscriptionDate} from '../../domain/subscription-preview.mjs';
const rupiah=value=>'Rp'+BigInt(value).toLocaleString('id-ID');
const empty={packages:[],tenants:[]};
import {useAdminRefresh} from '../components/use-admin-refresh';
const recoveryLabels={reset_owner:'Reset kata sandi',resend_setup:'Kirim ulang email pengaturan kata sandi',resend_reset:'Kirim ulang email reset kata sandi',migrate_owner_email:'Tetapkan email pelanggan',change_owner_email:'Ubah email pelanggan',resend_owner_email:'Kirim ulang konfirmasi email',cancel_owner_email:'Batalkan perubahan email'};
const successMessages=new Set(['Tersimpan','Akun dibuat. Email pengaturan dijadwalkan.','Email dijadwalkan.','Konfirmasi perubahan email masuk antrean.','Perubahan email dibatalkan.','Pendaftaran mandiri diaktifkan.','Pendaftaran mandiri dinonaktifkan.']);
const accountState=t=>t.suspension==='blocked'?'Terblokir':t.suspension==='limited'?'Terbatas':'Aktif';
const subscriptionState=t=>t.trial?Date.parse(t.expires_at)<=Date.now()?'Uji coba berakhir':'Uji coba':!t.expires_at?'Menunggu aktivasi':Date.parse(t.expires_at)<=Date.now()?'Kedaluwarsa':'Aktif';
function SubscriptionSummary({tenant,plan,preview}){
 return <div className="booking-subscription-summary">
  <dl>
   <div><dt>Status akun</dt><dd><Status active={accountState(tenant)==='Aktif'}>{accountState(tenant)}</Status></dd></div>
   <div><dt>Status langganan</dt><dd><Status active={['Aktif','Uji coba'].includes(subscriptionState(tenant))}>{subscriptionState(tenant)}</Status></dd></div>
   <div><dt>Jenis transaksi</dt><dd>{preview.transactionType}</dd></div>
   <div><dt>Masa aktif sekarang</dt><dd>{formatSubscriptionDate(tenant.expires_at)}</dd></div>
   <div><dt>Tambahan masa aktif</dt><dd>{plan.duration_days} hari</dd></div>
   <div><dt>Perkiraan masa aktif baru</dt><dd>{formatSubscriptionDate(preview.end)}</dd></div>
  </dl>
  <div className="booking-subscription-total"><span>Total pembayaran</span><strong>{rupiah(plan.price)}</strong></div>
 </div>;
}
export default function Admin({panel}){const [data,setData]=useState(empty),[message,setMessage]=useState(''),[busy,setBusy]=useState(false),[edit,setEdit]=useState(null),[loading,setLoading]=useState(true),[loadFailed,setLoadFailed]=useState(false),[refreshFailed,setRefreshFailed]=useState(false),[modal,setModal]=useState(''),[query,setQuery]=useState(''),[filter,setFilter]=useState(''),[accountFilter,setAccountFilter]=useState(''),[tenantId,setTenantId]=useState(''),[packageId,setPackageId]=useState(''),[recoveryTenantId,setRecoveryTenantId]=useState(''),[monitoring,setMonitoring]=useState([]),[monitoringPage,setMonitoringPage]=useState(1),[monitoringQ,setMonitoringQ]=useState('');
 const editForm=useRef(null),editTrigger=useRef(null),submitLock=useRef(false);
 const [resetConfirmation,setResetConfirmation]=useState(null),[signupConfirmation,setSignupConfirmation]=useState(null),[activationConfirmation,setActivationConfirmation]=useState(null),[suspendConfirmation,setSuspendConfirmation]=useState(null),[packageConfirmation,setPackageConfirmation]=useState(null);
 useEffect(()=>{if(edit){editForm.current?.querySelector('input[name="name"]')?.focus();}},[edit]);
 async function refresh(signal){
  const r=await fetch('/api/admin',{cache:'no-store',signal});
  if(!r.ok)throw Error('Gagal memuat data');
  const latest=await r.json();
  if(!signal?.aborted)setData(latest);
 }
 useEffect(()=>{
  const controller=new AbortController();
  fetch('/api/admin',{cache:'no-store',signal:controller.signal}).then(r=>{
   if(!r.ok)throw Error('Gagal memuat data');
   return r.json();
  }).then(latest=>{if(!controller.signal.aborted)setData(latest);}).catch(e=>{
   if(!controller.signal.aborted){setLoadFailed(true);setMessage(friendlyError(e));}
  }).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
  return ()=>controller.abort();
 },[]);
 useAdminRefresh(signal=>refresh(signal),{enabled:(panel==='pelanggan'||panel==='akun')&&!loading&&!busy&&!modal,polling:data.tenants.some(t=>t.pending),interval:5000,onError:()=>setRefreshFailed(true),onSuccess:()=>setRefreshFailed(false)});
 useEffect(()=>{if(panel!=='monitoring')return;const controller=new AbortController();fetch('/api/admin?monitoring=1&q='+encodeURIComponent(monitoringQ)+'&page='+monitoringPage,{cache:'no-store',signal:controller.signal}).then(async r=>{if(!r.ok)throw Error('Gagal memuat monitoring');return r.json();}).then(latest=>{if(!controller.signal.aborted)setMonitoring(latest.items??[]);}).catch(e=>{if(!controller.signal.aborted)console.warn(e);}).finally(()=>{if(!controller.signal.aborted){}});return()=>controller.abort();},[panel,monitoringQ,monitoringPage]);
 async function submit(e,action){
  e.preventDefault();
  if(submitLock.current||busy||resetConfirmation||activationConfirmation||suspendConfirmation||packageConfirmation)return;
  const form=e.currentTarget;
  const fields=Object.fromEntries(new FormData(form));
  const x=Object.assign(fields,{
   ...('price' in fields?{price:Number(fields.price)}:{}),
   ...('durationDays' in fields?{durationDays:Number(fields.durationDays)}:{})
  });
  if(action==='create_package'||action==='update_package'){Object.assign(x,{regularPrice:String(x.regularPrice??'').trim()===''?null:Number(x.regularPrice),featured:form.elements.featured.checked});}
  if(action==='update_package'){x.id=edit.id;x.active=form.elements.active.checked;if(edit.active&&!x.active){setMessage('');setPackageConfirmation({form,x});return;}}
  if(Object.hasOwn(recoveryLabels,action)){
   const tenant=data.tenants.find(t=>t.id===x.tenantId);
   if(!tenant){setMessage('Pilih pelanggan.');return;}
   const change=action.endsWith('_owner_email');
   if(change)x.username=tenant.username;else x.email=tenant.username;
   const label=recoveryLabels[action];
   const description=action==='cancel_owner_email'?'Pelanggan tetap dapat masuk dengan identitas saat ini.':action==='resend_owner_email'?'Tautan konfirmasi sebelumnya akan dibatalkan.':change?'Identitas saat ini tetap berlaku hingga pelanggan mengonfirmasi email baru.':action==='resend_setup'?'Tautan pengaturan sebelumnya akan dibatalkan.':'Sesi lama dicabut setelah pelanggan menyimpan kata sandi baru.';
   const target=x.email??tenant.emailChange?.email;
   setMessage('');setResetConfirmation({form,action,x,intent:{title:'Konfirmasi '+label.toLowerCase(),label,icon:'users',description,rows:[['Pelanggan',tenant.name],[change?'Email baru':'Email tujuan',target]]}});setModal('reset');return;
  }
  if(action==='activate'){
   const tenant=data.tenants.find(t=>t.id===x.tenantId),plan=data.packages.find(p=>p.id===x.packageId&&p.active);
   x.reference=String(x.reference??'').trim();
   if(!tenant||!plan||!x.reference){setMessage('Pilih pelanggan, paket aktif, dan isi referensi pembayaran.');return;}
   setMessage('');setActivationConfirmation({form,x:{...x,...(tenant.expires_at?{expectedEnd:new Date(tenant.expires_at).toISOString()}: {})},action:tenant.expires_at?'renew':'activate',tenant,plan,preview:subscriptionPreview(tenant.expires_at,plan.duration_days,Date.now(),tenant.subscription_count,tenant.trial)});setModal('activate');return;
  }
  if(action==='suspend'){
   const tenant=data.tenants.find(t=>t.id===x.tenantId);
   if(!tenant){setMessage('Pilih pelanggan.');return;}
   const states={none:'Normal',limited:'Terbatas',blocked:'Terblokir'},label={none:'Pulihkan akses',limited:'Batasi akses',blocked:'Blokir pelanggan'}[x.state];
   const description={none:'Pembatasan dicabut. Akses tetap mengikuti masa aktif langganan dan aturan publikasi.',limited:'Pelanggan tidak dapat membuat reservasi baru atau mengubah konfigurasi. Pembacaan dan penyelesaian transaksi tetap tersedia.',blocked:'Akses pelanggan dihentikan dan seluruh sesi akun dalam usaha ini dicabut.'}[x.state];
   setMessage('');setSuspendConfirmation({form,x,intent:{impact:{endpoint:'/api/admin',body:{action:'suspend',...x}},title:label+'?',label,danger:x.state!=='none',icon:'users',description,rows:[['Pelanggan',tenant.name+' — '+tenant.username],['Status saat ini',states[tenant.suspension]],['Status baru',states[x.state]],['Alasan',x.reason]]}});setModal('suspend');return;
  }
  await execute(form,action,x);
 }
 async function execute(form,action,x){
  if(submitLock.current)return;
  submitLock.current=true;setBusy(true);setMessage('');
  try{
   const r=await fetch('/api/admin',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,...x})});
   await responseJson(r);
   form?.reset();setEdit(null);setSignupConfirmation(null);setResetConfirmation(null);setActivationConfirmation(null);setSuspendConfirmation(null);setPackageConfirmation(null);setModal('');
   const success=action==='set_signup'?'Pendaftaran mandiri '+(x.enabled?'diaktifkan.':'dinonaktifkan.'):action==='create_owner'?'Akun dibuat. Email pengaturan dijadwalkan.':action==='cancel_owner_email'?'Perubahan email dibatalkan.':action.endsWith('_owner_email')?'Konfirmasi perubahan email masuk antrean.':Object.hasOwn(recoveryLabels,action)?'Email dijadwalkan.':'Tersimpan';
   try{await refresh();setMessage(success);}catch{setMessage('Perubahan tersimpan, tetapi data belum dapat diperbarui. Muat ulang halaman.');}
  }catch(e){setMessage(mutationError(e));}finally{submitLock.current=false;setBusy(false);}
 }
 if(loading)return <PageSkeleton variant={panel==='paket'?'dashboard':'list'} compact/>;
 if(loadFailed)return <p role="alert">{message||'Data belum dapat dimuat. Muat ulang halaman untuk mencoba lagi.'}</p>;
 const tenantOptions=data.tenants.map(t=><option key={t.id} value={t.id}>{t.name} — {t.username}</option>);
 const filtered=data.tenants.filter(t=>(!filter||subscriptionState(t)===filter)&&(!accountFilter||accountState(t)===accountFilter)&&[t.name,t.username,t.slug].some(v=>String(v||'').toLowerCase().includes(query.toLowerCase())));
 const recoveryTenant=data.tenants.find(t=>t.id===recoveryTenantId);
 const selectedTenant=data.tenants.find(t=>t.id===tenantId),selectedPackage=data.packages.find(p=>p.id===packageId&&p.active);
 const preview=selectedTenant&&selectedPackage?subscriptionPreview(selectedTenant.expires_at,selectedPackage.duration_days,Date.now(),selectedTenant.subscription_count,selectedTenant.trial):null;
 const activationLabel=preview?.transactionType==='Konversi uji coba'?'Aktifkan langganan':preview?.active?'Perpanjang langganan':preview?.transactionType==='Aktivasi kembali'?'Aktifkan kembali':'Aktifkan langganan';
 const date=x=>x?new Date(x).toLocaleString('id-ID'):'Belum aktif';
 return <><Notice message={modal?'':message} success={successMessages.has(message)} onDismiss={()=>setMessage('')}/>{panel==='pelanggan'&&<section className="booking-work-panel booking-admin-customers">
 <Stats items={[['Total pelanggan',data.tenantSummary?.total??data.tenants.length],['Langganan aktif',data.tenantSummary?.active??data.tenants.filter(t=>subscriptionState(t)==='Aktif').length],['Uji coba aktif',data.tenantSummary?.trial??data.tenants.filter(t=>subscriptionState(t)==='Uji coba').length],['Menunggu aktivasi',data.tenantSummary?.pending??data.tenants.filter(t=>subscriptionState(t)==='Menunggu aktivasi').length],['Kedaluwarsa',data.tenantSummary?.expired??data.tenants.filter(t=>subscriptionState(t)==='Kedaluwarsa').length],['Akun terblokir',data.tenantSummary?.blocked??data.tenants.filter(t=>accountState(t)==='Terblokir').length]]}/>
 {data.tenantSummary?.total>data.tenants.length&&<p>Daftar dan pencarian saat ini mencakup {data.tenants.length} pelanggan pertama.</p>}<div className="booking-work-toolbar mumix-record-toolbar"><label>Cari pelanggan<input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Nama, email, alamat"/></label><label>Status akun<select value={accountFilter} onChange={e=>setAccountFilter(e.target.value)}><option value="">Semua akun</option>{['Aktif','Terbatas','Terblokir'].map(s=><option key={s}>{s}</option>)}</select></label><label>Status langganan<select value={filter} onChange={e=>setFilter(e.target.value)}><option value="">Semua langganan</option>{['Aktif','Uji coba','Uji coba berakhir','Menunggu aktivasi','Kedaluwarsa'].map(s=><option key={s}>{s}</option>)}</select></label><button type="button" onClick={()=>{setMessage('');setModal('owner');}}>+ Tambah pelanggan</button></div>
 <div className="booking-work-toolbar"><p>Pendaftaran mandiri (uji coba 30 hari): <strong>{data.signupEnabled?'Aktif':'Nonaktif'}</strong></p><button type="button" disabled={busy} onClick={()=>{const enabled=!data.signupEnabled,label=enabled?'Aktifkan pendaftaran':'Nonaktifkan pendaftaran';setMessage('');setSignupConfirmation({enabled,intent:{title:label+'?',label,danger:!enabled,icon:'users',description:enabled?'Pengunjung dapat membuat akun sendiri dengan verifikasi email.':'Akun baru tidak dapat dibuat sendiri. Akun uji coba yang sudah ada tidak berubah.',rows:[['Status baru',enabled?'Aktif':'Nonaktif']]}});setModal('signup');}}>{data.signupEnabled?'Nonaktifkan pendaftaran':'Aktifkan pendaftaran'}</button></div>
 {modal==='signup'&&signupConfirmation&&<ConfirmDialog intent={signupConfirmation.intent} busy={busy} error={message} onCancel={()=>{setSignupConfirmation(null);setModal('');setMessage('');}} onConfirm={()=>execute(null,'set_signup',{enabled:signupConfirmation.enabled})}/>}
 {!filtered.length?<Empty>Tidak ada pelanggan yang sesuai.</Empty>:<><div className="booking-work-cards booking-mobile-cards">{filtered.map(t=><article key={t.id} className="booking-work-card"><div className="booking-work-card-head"><h3>{t.name}</h3></div><dl className="booking-precision-facts"><div><dt>{t.hasEmail?'Email':'Nama pengguna lama'}</dt><dd>{t.username}</dd></div><div><dt>Alamat</dt><dd>{t.slug||'Belum ditentukan'}</dd></div><div><dt>Status akun</dt><dd><Status active={accountState(t)==='Aktif'}>{accountState(t)}</Status></dd></div><div><dt>Status langganan</dt><dd><Status active={['Aktif','Uji coba'].includes(subscriptionState(t))}>{subscriptionState(t)}</Status></dd></div><div><dt>Masa berlaku</dt><dd>{date(t.expires_at)}</dd></div><div><dt>Publikasi</dt><dd>{({draft:'Draf',live:'Terbit',paused:'Dijeda'})[t.publication]||'Belum diterbitkan'}</dd></div></dl></article>)}</div><div className="table booking-desktop-table"><table><thead><tr><th>Usaha</th><th>Email</th><th>Alamat</th><th>Status akun</th><th>Status langganan</th><th>Masa berlaku</th></tr></thead><tbody>{filtered.map(t=><tr key={t.id}><td>{t.name}</td><td>{t.username}</td><td>{t.slug||'Belum ditentukan'}</td><td><Status active={accountState(t)==='Aktif'}>{accountState(t)}</Status></td><td><Status active={['Aktif','Uji coba'].includes(subscriptionState(t))}>{subscriptionState(t)}</Status></td><td>{date(t.expires_at)}</td></tr>)}</tbody></table></div></>}
 {modal==='owner'&&<Modal title="Tambah pelanggan" busy={busy} onClose={()=>{setModal('');setMessage('');}}><Notice message={message} onDismiss={()=>setMessage('')}/><form onSubmit={e=>submit(e,'create_owner')}><label>Nama usaha<input name="name" required maxLength={150}/></label><label>Email<input type="email" name="username" required autoComplete="email" maxLength={150}/></label><p>Pelanggan menerima tautan pengaturan kata sandi melalui email.</p><button disabled={busy}>Buat akun</button></form></Modal>}
 </section>}
{panel==='paket'&&<div className="booking-admin-plans">
 <section className="booking-admin-plan-list" aria-labelledby="booking-plan-list-title">
  <div className="booking-plan-list-heading"><div><h2 id="booking-plan-list-title">Daftar paket</h2><p>Kelola harga, durasi, dan ketersediaan paket.</p></div>{<button type="button" onClick={()=>{setEdit(null);setMessage('');setModal('package');}}>+ Tambah paket</button>}</div>
  {!data.packages.length?<p className="booking-plan-empty">Belum ada paket. Tambahkan paket pertama.</p>:<div className="booking-admin-plan-grid">{data.packages.map(p=>{
   const saving=savingsTenths(p.price,p.regular_price);
   return <article key={p.id} className="booking-admin-plan-card" data-featured={Boolean(p.featured&&p.active)}>
    <div className="booking-plan-card-heading"><h3>{p.name}</h3><span className="booking-plan-status" data-active={Boolean(p.active)}>{p.active?'Aktif':'Nonaktif'}</span></div>
    {p.featured&&<span className="booking-plan-featured">Paket unggulan</span>}
    <div className="booking-plan-price">{saving!==null&&<div className="booking-plan-reference"><del>{rupiah(p.regular_price)}</del>{saving>0&&<span>Hemat {(saving/10).toLocaleString('id-ID',{maximumFractionDigits:1})}%</span>}</div>}<strong>{rupiah(p.price)}</strong><span className="booking-plan-duration">{p.duration_days} hari</span></div>
    {p.description&&<p className="booking-plan-description">{p.description}</p>}
    <button className="booking-plan-edit" type="button" aria-label={'Edit paket '+p.name} disabled={busy} onClick={e=>{editTrigger.current=e.currentTarget;setEdit(p);setMessage('');setModal('package');}}>Edit paket</button>
   </article>;
  })}</div>}
 </section>
 {modal==='package'&&<Modal title={packageConfirmation?'Nonaktifkan paket?':edit?'Edit paket':'Tambah paket'} busy={busy} hideClose={Boolean(packageConfirmation)} onClose={()=>{if(packageConfirmation)setPackageConfirmation(null);else{setModal('');setEdit(null);}setMessage('');}}>{packageConfirmation&&<Confirmation heading={false} intent={{title:'Nonaktifkan paket?',label:'Nonaktifkan paket',danger:true,icon:'wallet',description:'Periksa dampak pada pelanggan yang sudah berlangganan.',rows:[['Paket',edit.name]],impact:{endpoint:'/api/admin',body:{action:'update_package',...packageConfirmation.x}}}} busy={busy} error={message} onCancel={()=>{setPackageConfirmation(null);setMessage('');}} onConfirm={()=>execute(packageConfirmation.form,'update_package',packageConfirmation.x)}/>} 
 <div hidden={Boolean(packageConfirmation)} style={{display:packageConfirmation?'none':'contents'}}><Notice message={message} onDismiss={()=>setMessage('')}/><form className="booking-admin-plan-form" ref={editForm} key={edit?.id||'new'} onSubmit={e=>submit(e,edit?'update_package':'create_package')}>
  <div className="booking-plan-form-heading"><h2>{edit?'Edit paket':'Tambah paket'}</h2><p>{edit?'Perbarui informasi paket '+edit.name+'.':'Tentukan informasi paket yang akan ditampilkan di beranda.'}</p></div>
  <div className="booking-plan-fields"><label>Nama<input name="name" defaultValue={edit?.name} required/></label><label>Durasi (hari)<input name="durationDays" type="number" min="1" max="3650" defaultValue={edit?.duration_days} required/></label>
  <label>Harga jual (rupiah)<input name="price" type="number" min="0" max="1000000000000" step="1" defaultValue={edit?.price} required/></label>
  <label>Harga normal / harga coret (opsional)<input name="regularPrice" type="number" min="1" max="1000000000000" step="1" defaultValue={edit?.regular_price??""}/></label>
  <p className="mumix-admin-note booking-plan-wide">Harga normal harus lebih tinggi dari harga jual. Kosongkan jika tidak ada diskon.</p>
  <label className="booking-plan-wide">Deskripsi<textarea name="description" rows={3} defaultValue={edit?.description}/></label></div>
  <div className="booking-plan-options"><label className="booking-checkbox"><input type="checkbox" name="featured" defaultChecked={edit?.featured??false}/> Paket unggulan</label><small>Maksimal satu paket aktif menjadi unggulan.</small>{edit&&<label className="booking-checkbox"><input type="checkbox" name="active" defaultChecked={edit.active}/> Aktif</label>}</div>
  <div className="booking-plan-actions">{edit&&<button className="booking-plan-cancel" type="button" disabled={busy} onClick={()=>{setEdit(null);setModal('');editTrigger.current?.focus();}}>Batal</button>}<button disabled={busy}>{busy?'Menyimpan…':'Simpan paket'}</button></div>
 </form></div></Modal>}
 </div>}
{panel==='langganan'&&<>
 <form className="booking-subscription-form" onSubmit={e=>submit(e,'activate')}>
  <div className="booking-subscription-heading"><h2>{preview?preview.transactionType+' langganan':'Aktivasi / perpanjangan'}</h2><p>Pastikan pembayaran langganan telah diterima.</p></div>
  <label>Pelanggan<select name="tenantId" required value={tenantId} disabled={busy} onChange={e=>setTenantId(e.target.value)}><option value="">Pilih pelanggan</option>{tenantOptions}</select></label>
  <label>Paket langganan<select name="packageId" required value={packageId} disabled={busy} onChange={e=>setPackageId(e.target.value)}><option value="">Pilih paket</option>{data.packages.filter(p=>p.active).map(p=><option key={p.id} value={p.id}>{p.name} — {p.duration_days} hari — {rupiah(p.price)}</option>)}</select></label>
  {preview&&<><SubscriptionSummary tenant={selectedTenant} plan={selectedPackage} preview={preview}/><p className="booking-subscription-note">{preview.active?'Sisa masa aktif sebelumnya tetap dipertahankan.':'Masa aktif dimulai saat aktivasi berhasil.'}</p></>}
  <label>Referensi pembayaran<input name="reference" required maxLength={150} disabled={busy} placeholder="Nomor referensi transaksi" aria-describedby="booking-subscription-reference-help"/><small id="booking-subscription-reference-help">Gunakan nomor transaksi pembayaran yang unik untuk pelanggan ini. Jangan gunakan ulang untuk pembayaran baru.</small></label>
  <button className="booking-subscription-submit" disabled={busy||!preview||!!activationConfirmation}>{busy?'Memproses…':activationLabel}</button>
 </form>
 <SubscriptionHistory key={tenantId+':'+(selectedTenant?.subscription_count??0)} tenant={selectedTenant}/>
 {modal==='activate'&&activationConfirmation&&<Modal title={'Konfirmasi '+activationConfirmation.preview.transactionType.toLowerCase()} busy={busy} hideClose onClose={()=>{setActivationConfirmation(null);setModal('');setMessage('');}}>
  <div className="booking-subscription-confirmation">
   <p>Pastikan pembayaran telah diterima dan data berikut sudah benar.</p>
   <dl className="booking-subscription-details"><div><dt>Pelanggan</dt><dd>{activationConfirmation.tenant.name} — {activationConfirmation.tenant.username}</dd></div><div><dt>Paket</dt><dd>{activationConfirmation.plan.name}</dd></div><div><dt>Referensi pembayaran</dt><dd>{activationConfirmation.x.reference}</dd></div></dl>
   <SubscriptionSummary tenant={activationConfirmation.tenant} plan={activationConfirmation.plan} preview={activationConfirmation.preview}/>
   {message&&<p className="booking-subscription-error" role="alert">{message}</p>}
   <div className="booking-subscription-actions"><button type="button" className="booking-work-secondary" autoFocus disabled={busy} onClick={()=>{setActivationConfirmation(null);setModal('');setMessage('');}}>Batal</button><button type="button" disabled={busy} onClick={()=>execute(activationConfirmation.form,activationConfirmation.action,activationConfirmation.x)}>{busy?'Memproses…':activationConfirmation.preview.transactionType==='Konversi uji coba'?'Aktifkan':activationConfirmation.preview.active?'Perpanjang':activationConfirmation.preview.transactionType==='Aktivasi kembali'?'Aktifkan kembali':'Aktifkan'}</button></div>
  </div>
 </Modal>}
 </>}
{panel==='monitoring'&&<section className="booking-work-panel"><h2>Monitoring Aktivitas Platform</h2><p className="muted">Log aktivitas admin dan sistem akan ditampilkan di sini.</p><form className="booking-work-panel booking-precision-account-form" style={{display:"inline-grid",gridAutoColumns:"minmax(0,1fr)",gap:8,marginBottom:12}}><label>Cari aktivitas<input name="q" defaultValue={monitoringQ} onChange={e=>{setMonitoringQ(e.target.value);setMonitoringPage(1);}} placeholder="Aksi, admin" maxLength={100}/></label><button type="submit" onClick={e=>e.preventDefault()}>Cari</button></form><table className="booking-admin-table"><thead><tr><th>Aktivitas</th><th>Admin</th><th>Waktu (WIB)</th></tr></thead><tbody>{monitoring.length?monitoring.map(r=><tr key={r.id}><td data-label="Aktivitas"><strong>{r.action}</strong></td><td data-label="Admin">{r.actor_username??"—"}</td><td data-label="Waktu (WIB)">{r.created_at?new Date(r.created_at).toLocaleString("id-ID",{timeZone:"Asia/Jakarta"}):"—"}</td></tr>):<tr><td colSpan={3} className="muted">Belum ada data aktivitas.</td></tr>}</tbody></table><div className="work-toolbar"><span>Halaman {monitoringPage}</span>{monitoringPage>1&&<button type="button" onClick={()=>setMonitoringPage(monitoringPage-1)}>Sebelumnya</button>}{monitoring.length>=10&&<button type="button" onClick={()=>setMonitoringPage(monitoringPage+1)}>Berikutnya</button>}</div></section>}
{panel==='akun'&&<>
 {modal==='suspend'&&suspendConfirmation&&<ConfirmDialog intent={suspendConfirmation.intent} busy={busy} error={message} onCancel={()=>{setSuspendConfirmation(null);setModal('');setMessage('');}} onConfirm={()=>execute(suspendConfirmation.form,'suspend',suspendConfirmation.x)}/>}
 {modal==='reset'&&resetConfirmation&&<ConfirmDialog intent={resetConfirmation.intent} busy={busy} error={message} onCancel={()=>{setResetConfirmation(null);setModal('');setMessage('');}} onConfirm={()=>execute(resetConfirmation.form,resetConfirmation.action,resetConfirmation.x)}/>}
 <form className="booking-work-panel booking-precision-account-form" onSubmit={e=>{e.preventDefault();const button=e.nativeEvent.submitter;if(button instanceof HTMLButtonElement)submit(e,button.value);}}>
  <h2>Kata sandi pelanggan</h2>{refreshFailed&&<p role="alert">Status belum dapat diperbarui. Sistem akan mencoba lagi.</p>}
  <label>Pelanggan<select name="tenantId" required value={recoveryTenantId} disabled={busy} onChange={e=>setRecoveryTenantId(e.target.value)}><option value="">Pilih pelanggan</option>{tenantOptions}</select></label>
  {recoveryTenant&&<>
   <p>{recoveryTenant.hasEmail?'Email aktif':'Nama pengguna lama'} <strong>{recoveryTenant.username}</strong></p>
   <EmailVerificationStatus verified={recoveryTenant.email_verified}/>
   {recoveryTenant.emailChange&&<p>Perubahan email: {recoveryTenant.emailChange.label}{recoveryTenant.emailChange.status==='pending'&&<> · {recoveryTenant.emailChange.email} · {recoveryTenant.emailChange.smtpLabel}</>}</p>}
   <p aria-live="polite">Kata sandi: <strong>{recoveryTenant.passwordLabel}</strong></p>
    {recoveryTenant.delivery&&!['completed','expired'].includes(recoveryTenant.delivery.status)&&<p>Pengiriman email kata sandi: {recoveryTenant.delivery.smtpLabel}</p>}
   {recoveryTenant.hasEmail&&recoveryTenant.active&&recoveryTenant.suspension!=='blocked'&&(recoveryTenant.password_setup_pending?
    <button value="resend_setup" disabled={busy}>{recoveryLabels.resend_setup}</button>:<>
     <button value="reset_owner" disabled={busy}>{recoveryLabels.reset_owner}</button>
     {recoveryTenant.delivery?.purpose==='reset'&&recoveryTenant.delivery.status!=='completed'&&<button value="resend_reset" disabled={busy}>{recoveryLabels.resend_reset}</button>}
    </>)}
  </>}
 </form>
 {recoveryTenant?.active&&recoveryTenant.suspension!=='blocked'&&recoveryTenant.emailChange?.status!=='pending'&&
   <form key={recoveryTenant.id} className="booking-work-panel booking-precision-account-form" onSubmit={e=>submit(e,recoveryTenant.hasEmail?'change_owner_email':'migrate_owner_email')}>
    <h2>Ubah email pelanggan</h2><input type="hidden" name="tenantId" value={recoveryTenant.id}/>
    <p>{recoveryTenant.hasEmail?"Email saat ini":"Nama pengguna lama"} <strong>{recoveryTenant.username}</strong></p>
    <label>Email baru<input type="email" name="email" autoComplete="email" maxLength={150} required disabled={busy}/></label>
    <button disabled={busy}>{recoveryTenant.hasEmail?'Ubah email pelanggan':'Tetapkan email pelanggan'}</button>
   </form>}
 {recoveryTenant?.active&&recoveryTenant.suspension!=='blocked'&&['pending','expired'].includes(recoveryTenant.emailChange?.status)&&
   <form className="booking-work-panel booking-precision-account-form" onSubmit={e=>{e.preventDefault();const button=e.nativeEvent.submitter;if(button instanceof HTMLButtonElement)submit(e,button.value);}}>
    <input type="hidden" name="tenantId" value={recoveryTenant.id}/>
    <p>Email baru <strong>{recoveryTenant.emailChange.email}</strong></p>
    <button value="resend_owner_email" disabled={busy}>Kirim ulang konfirmasi email</button>
    {recoveryTenant.emailChange.status==='pending'&&<button value="cancel_owner_email" disabled={busy}>Batalkan perubahan email</button>}
   </form>}
  <form className="booking-work-panel booking-precision-account-form" onSubmit={e=>submit(e,'suspend')}><h2>Penangguhan akun</h2><label>Pelanggan<select name="tenantId" required>{tenantOptions}</select></label><label>Status<select name="state"><option value="none">Normal</option><option value="limited">Terbatas</option><option value="blocked">Terblokir</option></select></label><label>Alasan<textarea name="reason" rows={3} required/></label><button disabled={busy}>Simpan status</button></form></>}</>;
}
