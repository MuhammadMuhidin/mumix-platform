// The write contract for new/edited reservations. Historical snapshots remain readable.
export function reservationServiceError(v){
 const c=v.config;
 if(v.durationMin!==v.durationMax||v.durationStep!==v.durationMin)return 'Gunakan satu durasi tetap per layanan.';
 if(v.minParticipants!==1||v.maxParticipants!==1)return 'Reservasi menggunakan satu unit, tanpa kapasitas peserta.';
 if(v.groups.length!==1||v.groups[0].selection!=='manual')return 'Pilih satu kelompok fasilitas dengan pemilihan manual.';
 if(c.pricing!=='session'||c.perParticipant||c.rates.length)return 'Gunakan harga tetap per sesi.';
 if(c.depositKind!=='percent')return 'Uang muka menggunakan persentase.';
 if(c.settleBefore!=='checkin')return 'Pembayaran harus lunas sebelum check-in.';
 if(c.autoComplete!==true)return 'Reservasi selesai otomatis setelah check-in, lunas dan jadwal berakhir.';
 if(c.operatorOnlyReschedule!==true||c.reschedule.confirmation!=='manual')return 'Perubahan jadwal harus dikonfirmasi operator.';
 if(c.refundRules.length>1||c.refundRules.some(r=>r.minMinutes!==0)||c.noShowRefundPercent!=null)return 'Gunakan satu kebijakan pengembalian dana.';
 if(c.fields.length)return 'Data tambahan pengunjung tidak didukung.';
 return '';
}
export function reservationResourceError(v){
 return v.kind!=='exclusive'||v.capacity!==1?'Gunakan sumber daya eksklusif.':'';
}

export const defaultBusinessReservationPolicy=Object.freeze({cancellationEnabled:false,refundPercent:0,rescheduleEnabled:false,cutoffMinutes:0,maxChanges:0});
export function businessPolicyFields(value=defaultBusinessReservationPolicy){
 return {cancellationEnabled:value.cancellationEnabled,refundEnabled:value.cancellationEnabled&&value.refundPercent>0,refundRules:value.cancellationEnabled&&value.refundPercent>0?[{minMinutes:0,percent:value.refundPercent}]:[],noShowRefundPercent:null,operatorOnlyReschedule:true,reschedule:{enabled:value.rescheduleEnabled,cutoffMinutes:value.cutoffMinutes,maxChanges:value.maxChanges,confirmation:'manual'}};
}
export function withBusinessReservationPolicy(config,value){
 return {...config,...businessPolicyFields(value)};
}
