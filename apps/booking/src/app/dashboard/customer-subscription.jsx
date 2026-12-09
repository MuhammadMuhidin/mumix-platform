import {db} from '../../server/db.mjs';

export default async function CustomerSubscription({actor}){
 if(actor.role!=='owner'||!actor.tenant_id)return null;
 const {rows:[info]}=await db().query(`SELECT statement_timestamp() AS as_of,t.expires_at,t.suspension,s.snapshot,s.start_at,s.end_at FROM tenants t LEFT JOIN LATERAL (SELECT snapshot,start_at,end_at FROM subscriptions WHERE tenant_id=t.id AND start_at<=now() ORDER BY start_at DESC,end_at DESC LIMIT 1) s ON true WHERE t.id=$1`,[actor.tenant_id]);
 if(!info)return null;
 const now=+new Date(info.as_of),end=info.expires_at?new Date(info.expires_at):null,remaining=end?Math.max(0,Math.ceil((+end-now)/86400000)):0;
 const status=!end?'Menunggu aktivasi':+end>now?'Aktif':'Kedaluwarsa';
 const fmt=value=>value?new Date(value).toLocaleString('id-ID',{timeZone:'Asia/Jakarta'})+' WIB':'—';
 const number=process.env.WHATSAPP_NUMBER;
 return <section className="booking-work-panel"><div className="booking-work-card-head"><h2>{info.snapshot?.name??'Belum ada paket'}</h2><span className="badge">{status}</span></div><dl className="booking-precision-facts"><div><dt>Durasi paket</dt><dd>{info.snapshot?.duration_days?info.snapshot.duration_days+' hari':'—'}</dd></div><div><dt>Mulai paket</dt><dd>{fmt(info.start_at)}</dd></div><div><dt>Berakhir</dt><dd>{fmt(end)}</dd></div><div><dt>Sisa masa aktif</dt><dd>{remaining} hari</dd></div><div><dt>Perpanjangan otomatis</dt><dd>Tidak</dd></div></dl>{info.suspension!=='none'&&<p>Akses akun dibatasi oleh admin.</p>}{status!=='Aktif'&&<p>Hubungi admin MUMIX untuk mengaktifkan atau memperpanjang langganan.</p>}{number&&/^\d{8,15}$/.test(number)&&<a className="button" href={'https://wa.me/'+number+'?text='+encodeURIComponent('Saya ingin '+(!end?'mengaktifkan':'memperpanjang')+' langganan MUMIX BOOKING.')}>{!end?'Aktifkan via WhatsApp':'Perpanjang via WhatsApp'}</a>}</section>;
}
