// Presentation only: the server remains the authority for all action decisions.
const shortLabels={
 'Layanan kehilangan sumber daya wajib':'Layanan tanpa pengganti',
 'Layanan dengan alternatif':'Layanan dengan pengganti',
 'Layanan membutuhkan pembayaran di muka':'Layanan bayar di muka',
 'Pelanggan dengan langganan berjalan atau terjadwal':'Pelanggan berlangganan',
 'Transaksi selesai belum lunas':'Transaksi belum lunas',
 'Histori reservasi atau alokasi':'Riwayat reservasi atau alokasi'
};
const links={
 layanan:'Kelola layanan','sumber-daya':'Kelola sumber daya',operasional:'Kelola reservasi',
 jadwal:'Kelola jadwal',pembayaran:'Kelola pembayaran',publikasi:'Kelola publikasi',usaha:'Lengkapi profil'
};
export function confirmationView(intent,impact){
 const decision=impact?.decision||'PENDING';
 const blocked=decision==='BLOCK';
 const facts=(impact?.facts||[]).filter(f=>Number(f.count)>0).map(f=>({...f,label:shortLabels[f.label]||f.label}));
 const command=intent.impact?.body;
 const catalog=intent.impact?.endpoint==='/api/catalog';
 const target=intent.subject||intent.rows?.find(([label])=>['Sumber daya','Layanan','Metode pembayaran','Pelanggan','Paket','Nama pengguna','Data','Metode'].includes(label))?.[1];
 const routes=new Set();
 const blocks=(impact?.blocks||[]).map(message=>{
  if(catalog){
   if(/Layanan tanpa pengganti:|Ubah hubungan layanan|Kapasitas di bawah minimum peserta layanan/.test(message))routes.add('layanan');
   else if(/Lengkapi sumber daya aktif|Kapasitas sumber daya bersama/.test(message))routes.add('sumber-daya');
   else if(/metode pembayaran/i.test(message))routes.add('pembayaran');
   else if(/layanan terakhir|Belum ada layanan/.test(message))routes.add('layanan');
   else if(/Lengkapi profil/.test(message))routes.add('usaha');
   else if(/reservasi aktif/i.test(message))routes.add('operasional');
   else if(/sesi/i.test(message))routes.add('jadwal');
   if(/Jeda publikasi/.test(message))routes.add('publikasi');
  }
  if(catalog&&command?.action==='master_state'&&command.data?.kind==='resource'&&/^Layanan tanpa pengganti:/.test(message)){
   const lost=facts.find(f=>f.label==='Layanan tanpa pengganti');
   if(lost?.names?.length)return 'Tambahkan sumber daya pengganti pada layanan terkait terlebih dahulu.';
  }
  if(intent.impact?.endpoint==='/api/admin'&&command?.action==='suspend'&&/^Masih ada .*Gunakan status Terbatas/.test(message)&&facts.length)return 'Masih ada kewajiban yang belum selesai. Gunakan status Terbatas hingga seluruh kewajiban selesai.';
  return message;
 });
 const action=String(intent.label||'').toLowerCase();
 const title=blocked?(action.startsWith('nonaktifkan')?'Tidak bisa dinonaktifkan':action.startsWith('aktifkan')?'Tidak bisa diaktifkan':action.startsWith('hapus')?'Tidak bisa dihapus':'Tindakan tidak dapat dilanjutkan'):intent.title;
 const rows=(intent.rows||[]).filter(([label,value])=>!(command?.action==='master_state'&&(['Status saat ini','Status baru'].includes(label)||value===target))&&!(blocked&&['Status saat ini','Status baru'].includes(label)));
 const primaryFacts=blocked?facts.filter(f=>f.label==='Layanan tanpa pengganti'||(intent.impact?.endpoint==='/api/admin'&&command?.action==='suspend')):[];
 const detailFacts=facts.filter(f=>!primaryFacts.includes(f));
 return {decision,blocked,title,target,rows,primaryFacts,detailFacts,blocks,warnings:[...new Set(impact?.warnings||[])],links:[...routes].map(id=>({href:'/dashboard?bagian='+id,label:links[id]}))};
}
