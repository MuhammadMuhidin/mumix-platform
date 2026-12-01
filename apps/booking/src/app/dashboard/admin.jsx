'use client';
import PageSkeleton from '../components/page-skeleton';
import {useEffect,useRef,useState} from 'react';
import {savingsTenths} from '../../domain/plan-pricing.mjs';
const rupiah=value=>'Rp'+BigInt(value).toLocaleString('id-ID');
const empty={packages:[],tenants:[]};
export default function Admin({panel}){const [data,setData]=useState(empty),[message,setMessage]=useState(''),[busy,setBusy]=useState(false),[edit,setEdit]=useState(null),[loading,setLoading]=useState(true),[loadFailed,setLoadFailed]=useState(false);
 const editForm=useRef(null),editTrigger=useRef(null);
 useEffect(()=>{if(edit){editForm.current?.querySelector('input[name="name"]')?.focus();}},[edit]);
 async function refresh(){const r=await fetch('/api/admin',{cache:'no-store'});if(!r.ok)throw Error('Gagal memuat data');setData(await r.json());}
 useEffect(()=>{fetch('/api/admin',{cache:'no-store'}).then(r=>{if(!r.ok)throw Error('Gagal memuat data');return r.json();}).then(setData).catch(e=>{setLoadFailed(true);setMessage(e.message);}).finally(()=>setLoading(false));},[]);
 async function submit(e,action){e.preventDefault();const form=e.currentTarget;const x=Object.fromEntries(new FormData(form));if('price'in x)x.price=Number(x.price);if('durationDays'in x)x.durationDays=Number(x.durationDays);if(action==='create_package'||action==='update_package'){x.regularPrice=x.regularPrice.trim()===''?null:Number(x.regularPrice);x.featured=form.elements.featured.checked;}if(action==='update_package'){x.id=edit.id;x.active=form.elements.active.checked;}setBusy(true);setMessage('');try{const r=await fetch('/api/admin',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,...x})});const j=await r.json();if(!r.ok)throw Error(j.error);form.reset();setEdit(null);await refresh();setMessage('Tersimpan');}catch(e){setMessage(e.message);}finally{setBusy(false);}}
 if(loading)return <PageSkeleton variant={panel==='paket'?'dashboard':'list'} compact/>;
 if(loadFailed)return <p role="alert">{message||'Data belum dapat dimuat. Muat ulang halaman untuk mencoba lagi.'}</p>;
 const tenantOptions=data.tenants.map(t=><option key={t.id} value={t.id}>{t.name} — {t.username}</option>);
 return <><p role="status" className="booking-admin-message">{message}</p>{panel==='pelanggan'&&<><section><h2>Pelanggan</h2><div className="table"><table><thead><tr><th>Usaha</th><th>Slug</th><th>Langganan</th><th>Penangguhan</th></tr></thead><tbody>{data.tenants.map(t=><tr key={t.id}><td>{t.name} ({t.username})</td><td>{t.slug||'Belum ditentukan'}</td><td>{t.expires_at?new Date(t.expires_at).toLocaleString('id-ID'):'Belum aktif'}</td><td>{t.suspension}</td></tr>)}</tbody></table></div></section>
 <form onSubmit={e=>submit(e,'create_owner')}><h2>Tambah pelanggan</h2><label>Nama usaha<input name="name" required maxLength={150}/></label><label>Nama pengguna<input name="username" required autoComplete="off"/></label><label>Kata sandi awal<input name="password" type="password" minLength={12} maxLength={256} required autoComplete="new-password"/></label><button disabled={busy}>Buat akun</button></form>
 </>}
{panel==='paket'&&<div className="booking-admin-plans">
 <section className="booking-admin-plan-list" aria-labelledby="booking-plan-list-title">
  <div className="booking-plan-list-heading"><div><h2 id="booking-plan-list-title">Daftar paket</h2><p>Kelola harga, durasi, dan ketersediaan paket.</p></div>{<span className="booking-plan-count">{data.packages.length} paket</span>}</div>
  {!data.packages.length?<p className="booking-plan-empty">Belum ada paket. Tambahkan paket pertama di bawah.</p>:<div className="booking-admin-plan-grid">{data.packages.map(p=>{
   const saving=savingsTenths(p.price,p.regular_price);
   return <article key={p.id} className="booking-admin-plan-card" data-featured={Boolean(p.featured&&p.active)}>
    <div className="booking-plan-card-heading"><h3>{p.name}</h3><span className="booking-plan-status" data-active={Boolean(p.active)}>{p.active?'Aktif':'Nonaktif'}</span></div>
    {p.featured&&<span className="booking-plan-featured">Paket unggulan</span>}
    <div className="booking-plan-price">{saving!==null&&<div className="booking-plan-reference"><del>{rupiah(p.regular_price)}</del>{saving>0&&<span>Hemat {(saving/10).toLocaleString('id-ID',{maximumFractionDigits:1})}%</span>}</div>}<strong>{rupiah(p.price)}</strong><span className="booking-plan-duration">{p.duration_days} hari</span></div>
    {p.description&&<p className="booking-plan-description">{p.description}</p>}
    <button className="booking-plan-edit" type="button" aria-label={'Edit paket '+p.name} disabled={busy} onClick={e=>{editTrigger.current=e.currentTarget;setEdit(p);}}>Edit paket</button>
   </article>;
  })}</div>}
 </section>
 <form className="booking-admin-plan-form" ref={editForm} key={edit?.id||'new'} onSubmit={e=>submit(e,edit?'update_package':'create_package')}>
  <div className="booking-plan-form-heading"><h2>{edit?'Edit paket':'Tambah paket'}</h2><p>{edit?'Perbarui informasi paket '+edit.name+'.':'Tentukan informasi paket yang akan ditampilkan di beranda.'}</p></div>
  <div className="booking-plan-fields"><label>Nama<input name="name" defaultValue={edit?.name} required/></label><label>Durasi (hari)<input name="durationDays" type="number" min="1" max="3650" defaultValue={edit?.duration_days} required/></label>
  <label>Harga jual (rupiah)<input name="price" type="number" min="0" max="1000000000000" step="1" defaultValue={edit?.price} required/></label>
  <label>Harga normal / harga coret (opsional)<input name="regularPrice" type="number" min="1" max="1000000000000" step="1" defaultValue={edit?.regular_price??""}/></label>
  <p className="mumix-admin-note booking-plan-wide">Harga normal harus lebih tinggi dari harga jual. Kosongkan jika tidak ada diskon.</p>
  <label className="booking-plan-wide">Deskripsi<textarea name="description" rows={3} defaultValue={edit?.description}/></label></div>
  <div className="booking-plan-options"><label className="booking-checkbox"><input type="checkbox" name="featured" defaultChecked={edit?.featured??false}/> Paket unggulan</label><small>Maksimal satu paket aktif menjadi unggulan.</small>{edit&&<label className="booking-checkbox"><input type="checkbox" name="active" defaultChecked={edit.active}/> Aktif</label>}</div>
  <div className="booking-plan-actions">{edit&&<button className="booking-plan-cancel" type="button" disabled={busy} onClick={()=>{setEdit(null);editTrigger.current?.focus();}}>Batal</button>}<button disabled={busy}>{busy?'Menyimpan…':'Simpan paket'}</button></div>
 </form>
 </div>}
{panel==='langganan'&&<><form onSubmit={e=>submit(e,'activate')}><h2>Aktivasi / perpanjangan</h2><p>Pastikan pembayaran langganan telah diterima.</p><label>Pelanggan<select name="tenantId" required>{tenantOptions}</select></label><label>Paket<select name="packageId" required>{data.packages.filter(p=>p.active).map(p=><option key={p.id} value={p.id}>{p.name} — Rp{Number(p.price).toLocaleString("id-ID")}</option>)}</select></label><label>Referensi pembayaran unik<input name="reference" required/></label><button disabled={busy}>Aktifkan</button></form>
 </>}
{panel==='akun'&&<><form onSubmit={e=>submit(e,'reset_owner')}><h2>Reset kata sandi pemilik</h2><label>Pelanggan<select name="tenantId" required>{tenantOptions}</select></label><label>Kata sandi baru<input name="password" type="password" minLength={12} maxLength={256} required autoComplete="new-password"/></label><button disabled={busy}>Reset dan cabut sesi</button></form>
 <form onSubmit={e=>submit(e,'suspend')}><h2>Penangguhan</h2><label>Pelanggan<select name="tenantId" required>{tenantOptions}</select></label><label>Status<select name="state"><option value="none">Normal</option><option value="limited">Terbatas</option><option value="blocked">Terblokir</option></select></label><label>Alasan<input name="reason" required/></label><button disabled={busy}>Simpan status</button></form></>}</>;
}
