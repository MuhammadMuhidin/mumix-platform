import {db} from './db.mjs';
import {profile} from '../domain/config.mjs';
export async function bookingOnboarding(actor){
 if(actor.role!=='owner'||!actor.tenant_id||actor.suspension!=='none'&&actor.suspension!=='active'&&actor.suspension!=='normal')return null;
 if(!actor.expires_at||new Date(actor.expires_at)<=new Date())return null;
 const {rows:[t]}=await db().query(`SELECT t.name,t.slug,t.timezone,t.config,t.publication,
 EXISTS(SELECT 1 FROM resources WHERE tenant_id=t.id AND active) AS resource,
 EXISTS(SELECT 1 FROM services s WHERE s.tenant_id=t.id AND s.active AND EXISTS(SELECT 1 FROM service_resources g WHERE g.tenant_id=s.tenant_id AND g.service_id=s.id) AND NOT EXISTS(SELECT 1 FROM service_resources g JOIN resources r ON (r.tenant_id,r.id)=(g.tenant_id,g.resource_id) WHERE g.tenant_id=s.tenant_id AND g.service_id=s.id GROUP BY g.group_key HAVING count(*) FILTER(WHERE r.active)=0)) AS service,
 EXISTS(SELECT 1 FROM payment_methods WHERE tenant_id=t.id AND active) AS method,
 EXISTS(SELECT 1 FROM services WHERE tenant_id=t.id AND active AND payment_mode<>'onsite' AND (price>0 OR EXISTS(SELECT 1 FROM jsonb_array_elements(config->'rates') x WHERE (x->>'amount')::bigint>0))) AS needs_method
 FROM tenants t WHERE t.id=$1`,[actor.tenant_id]);
 if(!t)return null;
 const step=(id,label,done,optional=false)=>({id,label,href:'/dashboard?bagian='+id,done,optional});
 return [step('usaha','Lengkapi profil dan jadwal usaha',profile.safeParse({slug:t.slug,name:t.name,timezone:t.timezone,...t.config}).success),step('sumber-daya','Tambahkan sumber daya aktif',t.resource),step('layanan','Siapkan layanan dengan sumber daya aktif',t.service),step('pembayaran','Atur metode pembayaran',t.method,!t.needs_method),step('publikasi','Publikasikan halaman reservasi',t.publication==='live')];
}
