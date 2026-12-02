import {reservationTerms} from '../../domain/reservation-policy.mjs';

export function PolicyRows({rows}){
 return <dl className="booking-compact-policy-rows">{rows.map(([label,description,restricted])=><div key={label} data-restricted={restricted}><dt>{label}</dt><dd>{label==='Pengembalian dana'?description.split('; ').map((part,index)=><span key={index}>{part}</span>):description}</dd></div>)}</dl>;
}

export default function ReservationTerms({policy,total,review=false}){
 const rows=reservationTerms(policy,total);
 return <div className="booking-policy-notice" data-restricted={rows.some(r=>r[2])}><h3>Ketentuan penting</h3><PolicyRows rows={rows}/>{review&&<p><strong>Pastikan detail reservasi sudah benar sebelum melanjutkan.</strong></p>}</div>;
}
