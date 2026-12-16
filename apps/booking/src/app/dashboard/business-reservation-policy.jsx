'use client';
import {useState} from 'react';
import {businessReservationPolicy} from '../../domain/config.mjs';
import {defaultBusinessReservationPolicy} from '../../domain/reservation-standard.mjs';
export default function BusinessReservationPolicyForm({value,busy,onSave}){
 const [v,setV]=useState(()=>({...defaultBusinessReservationPolicy,...value})),[error,setError]=useState('');
 function submit(e){e.preventDefault();const parsed=businessReservationPolicy.safeParse(v);if(!parsed.success){setError('Periksa persentase, batas waktu dan jumlah perubahan.');return;}setError('');onSave({action:'reservation_policy',data:parsed.data});}
 return <section className="booking-work-panel"><h2>Kebijakan reservasi usaha</h2><p>Berlaku untuk pemesanan baru pada layanan standar. Reservasi terdahulu dan layanan lama yang belum dikonversi tetap mengikuti aturan awal.</p><form className="booking-work-form" onSubmit={submit}>
 <label className="booking-work-check"><input type="checkbox" checked={v.cancellationEnabled} onChange={e=>setV({...v,cancellationEnabled:e.target.checked,refundPercent:e.target.checked?v.refundPercent:0})}/><span>Izinkan pembatalan oleh pengunjung</span></label>
 {v.cancellationEnabled&&<label>Pengembalian dana (%)<input type="number" required min={0} max={100} step={1} value={Number.isNaN(v.refundPercent)?'':v.refundPercent} onChange={e=>setV({...v,refundPercent:e.target.valueAsNumber})}/></label>}
 <p>Pengembalian dana dilaksanakan pengelola di luar MUMIX Reservasi.</p>
 <label className="booking-work-check"><input type="checkbox" checked={v.rescheduleEnabled} onChange={e=>setV({...v,rescheduleEnabled:e.target.checked,maxChanges:e.target.checked?1:0,cutoffMinutes:0})}/><span>Izinkan operator mengubah jadwal</span></label>
 {v.rescheduleEnabled&&<><label>Batas perubahan sebelum jadwal (menit)<input type="number" required min={0} max={525600} step={1} value={Number.isNaN(v.cutoffMinutes)?'':v.cutoffMinutes} onChange={e=>setV({...v,cutoffMinutes:e.target.valueAsNumber})}/></label><label>Maksimal perubahan<input type="number" required min={1} max={10} step={1} value={Number.isNaN(v.maxChanges)?'':v.maxChanges} onChange={e=>setV({...v,maxChanges:e.target.valueAsNumber})}/></label></>}
 {error&&<p role="alert">{error}</p>}<button disabled={busy} type="submit">Simpan kebijakan usaha</button></form></section>;
}
