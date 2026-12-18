import {cancellationAllowed,rescheduleAllowed,publicRescheduleAllowed} from './reservation-policy.mjs';
export const statuses={
 held:['Menunggu pembayaran','warning','Lakukan pembayaran awal dan kirim bukti sebelum batas waktu.'],
 proof_pending:['Menunggu verifikasi','warning','Bukti pembayaran sedang diperiksa. Pantau halaman ini untuk mengetahui hasilnya.'],
 approval_pending:['Menunggu persetujuan','warning','Pengajuan Anda sedang menunggu persetujuan pengelola.'],
 correction:['Perbaiki pembayaran','danger','Periksa catatan pengelola. Jangan transfer ulang sebelum pembayaran sebelumnya dipastikan.'],
 confirmed:['Terkonfirmasi','success','Reservasi telah dikonfirmasi. Tunjukkan kode check-in saat tiba.'],
 checked_in:['Hadir','success','Check-in sudah tercatat. Selamat menikmati layanan.'],
 completed:['Selesai','success','Reservasi telah selesai. Terima kasih.'],
 cancelled:['Dibatalkan','neutral','Reservasi telah dibatalkan. Periksa informasi pengembalian dana jika ada.'],
 rejected:['Ditolak','danger','Pengajuan tidak disetujui. Hubungi pengelola jika memerlukan informasi.'],
 expired:['Kedaluwarsa','neutral','Batas waktu pengajuan telah berakhir.'],
 no_show:['Tidak hadir','neutral','Reservasi tercatat sebagai tidak hadir.']
};
export function statusInfo(status,flowVersion=1){const info=statuses[status]??['Status reservasi','neutral','Pantau halaman ini untuk pembaruan.'];return flowVersion===2&&status==='approval_pending'?['Menunggu konfirmasi',info[1],info[2]]:flowVersion===2&&status==='checked_in'?['Berlangsung',info[1],info[2]]:info;}
export const reservationStatusLabels=Object.fromEntries(Object.keys(statuses).map(status=>[status,statusInfo(status,2)[0]]));
export const proofLabels={pending_scan:'Sedang diperiksa',pending:'Menunggu verifikasi',accepted:'Diterima',rejected:'Ditolak'};
export const changeLabels={pending:'Menunggu persetujuan',approved:'Disetujui',rejected:'Ditolak',expired:'Kedaluwarsa'};
export function remainingPayment(d){return Math.max(0,Number(d.total)-Number(d.received)+Number(d.refunded??0));}
export function statusSchedule(start,end,zone){
 const date=x=>new Date(x).toLocaleDateString('id-ID',{timeZone:zone,weekday:'long',day:'numeric',month:'long',year:'numeric'});
 const time=x=>new Date(x).toLocaleTimeString('id-ID',{timeZone:zone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).replace('.',':');
 const label={ 'Asia/Jakarta':'WIB','Asia/Pontianak':'WIB','Asia/Makassar':'WITA','Asia/Jayapura':'WIT'}[zone]??zone;
 return {date:date(start),time:time(start)+' – '+(date(start)===date(end)?'':date(end)+', ')+time(end)+' '+label};
}

// A pending cancellation is an active request, not another available action.
export function cancellationActions(data,{operator=false,now=Date.now()}={}){
 const pending=data.cancellations?.find(c=>c.state==='pending')??null;
 const active=['held','proof_pending','approval_pending','correction','confirmed'].includes(data.status);
 return {pending,canCancel:active&&!pending&&(operator||cancellationAllowed(data.policy??data)),canChange:(operator||publicRescheduleAllowed(data.policy??data))&&rescheduleAvailability(data,now).available};
}

export function initialPaymentDue(upfront,net){return Math.max(0,Number(upfront)-Number(net));}

export function rescheduleAvailability(data,now=Date.now()){
 const policy=(data.policy??data).reschedule,enabled=rescheduleAllowed(data.policy??data);
 const changes=data.changes??[],approved=changes.filter(c=>c.state==='approved').length;
 const remaining=Math.max(0,(policy?.maxChanges??0)-approved);
 const result=(reason)=>({available:reason===null,reason,remaining,max:policy?.maxChanges??0});
 if(!enabled)return result('disabled');
 if(data.status!=='confirmed')return result('status');
 if(data.cancellations?.some(c=>c.state==='pending'))return result('cancellation');
 if(changes.some(c=>c.state==='pending'))return result('pending');
 if(remaining===0)return result('limit');
 const start=+new Date(data.start);
 if(!Number.isFinite(start)||start<=now||start-now<(policy.cutoffMinutes??0)*60000)return result('cutoff');
 return result(null);
}
export const rescheduleReasonLabels={pending:'Perubahan jadwal sedang diproses. Tunggu keputusan pengelola sebelum mengajukan kembali.',limit:'Kesempatan perubahan jadwal telah habis.',cutoff:'Batas waktu pengajuan perubahan telah berakhir.',cancellation:'Pembatalan sedang diproses.'};
