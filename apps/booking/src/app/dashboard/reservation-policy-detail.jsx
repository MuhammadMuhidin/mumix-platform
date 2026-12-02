import {reservationTerms} from '../../domain/reservation-policy.mjs';
import {snapshotRuleRows} from '../../domain/profile-form.mjs';
import {PolicyRows} from '../components/reservation-terms';
const modeLabels={onsite:'Bayar di tempat',deposit:'Uang muka',prepaid:'Bayar penuh di muka'};
const compactLabels={leadMin:'Paling lambat',leadMax:'Paling jauh',holdMinutes:'Batas pembayaran',retryMinutes:'Perbaikan bukti',maxRetries:'Kirim ulang bukti',verificationMinutes:'Target verifikasi',approvalMinutes:'Target persetujuan',earlyMinutes:'Check-in paling awal',lateMinutes:'Toleransi terlambat'};

export default function ReservationPolicyDetail({detail:d}){
 const policy=d.policy??{},terms=reservationTerms(policy,d.total),groups=snapshotRuleRows(d.reservationRules??{});
 const paymentRows=[
  ['Pembayaran',modeLabels[d.paymentMode]??'Tidak tercatat'],
  ['Konfirmasi',d.confirmation==='auto'?'Otomatis':d.confirmation==='manual'?'Persetujuan pengelola':'Tidak tercatat'],
  ...(groups.find(g=>g.keys.includes('holdMinutes'))?.rows??[]).filter(row=>d.flowVersion!==2||row.key==='holdMinutes').map(row=>[compactLabels[row.key],row.key==='maxRetries'&&row.value!=='Tidak tercatat'?'Maks. '+row.value:row.value]),
  ...(policy.settleBefore?[['Pelunasan',policy.settleBefore==='checkin'?'Sebelum check-in':'Sebelum selesai']]:[])
 ];
 const visibleGroups=groups.map(group=>({...group,visibleRows:(group.keys.includes('holdMinutes')?paymentRows:group.rows.map(row=>[compactLabels[row.key],row.value])).filter(([,value])=>value!=='Tidak tercatat')})).filter(group=>group.visibleRows.length>0);
 return <details className="booking-cancel-history booking-policy-detail">
  <summary>Aturan saat dibuat</summary>
  <div className="booking-policy-detail-body">
   <p className="booking-policy-origin">Aturan saat reservasi dibuat, bukan pengaturan terbaru.</p>
   <section><h3>Kebijakan layanan</h3><PolicyRows rows={terms}/></section>
   {visibleGroups.map(group=><section key={group.title}>
    <h3>{group.keys.includes('earlyMinutes')?'Kedatangan':group.title}</h3>
    <PolicyRows rows={group.visibleRows}/>
   </section>)}
   {typeof d.termsAccepted==='boolean'&&<section><PolicyRows rows={[[ 'Ketentuan disetujui',d.termsAccepted?'Disetujui':'Tidak disetujui']]}/></section>}
   {d.flowVersion!==2&&<p className="booking-profile-hint">Target pelayanan bukan jaminan persetujuan otomatis.</p>}
  </div>
 </details>;
}
