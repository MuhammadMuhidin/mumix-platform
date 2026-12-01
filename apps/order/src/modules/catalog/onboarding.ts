import {tenantTask} from "@/modules/auth/guards";
export function orderOnboarding(token:string|undefined){
 return tenantTask(token,{owner:true},async(tx,a)=>{
  const t=a.tenant_id;
  const [row]=await tx.$queryRaw<{identity:boolean;category:boolean;menu:boolean;table:boolean;method:boolean;hours:boolean}[]>`
   SELECT EXISTS(SELECT 1 FROM outlets WHERE id=${t}::uuid AND name<>'' AND slug<>'') AS identity,
    EXISTS(SELECT 1 FROM categories WHERE tenant_id=${t}::uuid AND archived_at IS NULL) AS category,
    EXISTS(SELECT 1 FROM menu_items m JOIN categories c ON (c.tenant_id,c.id)=(m.tenant_id,m.category_id) WHERE m.tenant_id=${t}::uuid AND m.active AND m.available AND m.archived_at IS NULL AND c.archived_at IS NULL) AS menu,
    EXISTS(SELECT 1 FROM dining_tables WHERE tenant_id=${t}::uuid AND active AND archived_at IS NULL AND qr_token IS NOT NULL) AS "table",
    EXISTS(SELECT 1 FROM payment_methods WHERE tenant_id=${t}::uuid AND active AND archived_at IS NULL) AS method,
    EXISTS(SELECT 1 FROM opening_hours WHERE tenant_id=${t}::uuid) AS hours`;
  const step=(id:string,label:string,panel:string,done:boolean)=>({id,label,href:"/dashboard/manage?bagian="+panel,done});
  return [step("identity","Identitas outlet","identitas",row.identity),step("hours","Atur jadwal operasional","jadwal",row.hours),step("category","Buat kategori menu","kategori",row.category),step("menu","Tambahkan menu yang tersedia","menu",row.menu),step("table","Siapkan meja dan QR","meja",row.table),step("method","Atur metode pembayaran","metode",row.method)];
 });
}
