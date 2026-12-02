import {reservationTerms} from '../../domain/reservation-policy.mjs';
import {snapshotRuleRows} from '../../domain/profile-form.mjs';
import {WorkIcon} from './work-ui';
const modeLabels={onsite:'Bayar di tempat',deposit:'Uang muka',prepaid:'Bayar penuh di muka'};
export default function ReservationPolicyDetail({detail:d}){
 const policy=d.policy??{},terms=reservationTerms(policy,d.total),groups=snapshotRuleRows(d.reservationRules??{});
 return <details className="booking-cancel-history booking-policy-detail"><summary>Ketentuan saat reservasi dibuat</summary><div className="booking-policy-detail-body"><p className="booking-policy-origin"><WorkIcon name="info"/> Ketentuan ini mengikuti konfigurasi ketika reservasi dibuat, bukan konfigurasi terbaru.</p>
 <section><h3>Kebijakan layanan</h3><dl>{terms.map(([label,value,restricted])=><div key={label} data-restricted={restricted}><dt>{label}</dt><dd>{value}</dd></div>)}<div><dt>Metode pembayaran</dt><dd>{modeLabels[d.paymentMode]??'Tidak tercatat'}</dd></div><div><dt>Konfirmasi</dt><dd>{d.confirmation==='auto'?'Otomatis':d.confirmation==='manual'?'Persetujuan pengelola':'Tidak tercatat'}</dd></div>{policy.settleBefore&&<div><dt>Pelunasan</dt><dd>{policy.settleBefore==='checkin'?'Sebelum check-in':'Sebelum selesai'}</dd></div>}<div><dt>Persetujuan ketentuan</dt><dd>{d.termsAccepted===true?'Tercatat':'Tidak tercatat'}</dd></div></dl></section>
 {groups.map(group=><section key={group.title}><h3>{group.title}</h3><dl>{group.rows.map(row=><div key={row.key}><dt>{row.label}</dt><dd>{row.value}</dd></div>)}</dl></section>)}
 {groups.some(group=>group.rows.some(row=>row.value==='Tidak tercatat'))&&<p className="booking-profile-hint">Sebagian aturan historis belum disimpan pada versi sebelumnya, sehingga tidak diisi dari pengaturan usaha saat ini.</p>}
 <p className="booking-profile-hint">Target verifikasi dan persetujuan adalah target pelayanan, bukan jaminan persetujuan otomatis.</p></div></details>;
}
