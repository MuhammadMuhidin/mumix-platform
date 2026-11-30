import {z} from "zod";
import {tenantTask} from "@/modules/auth/guards";
import {Prisma} from "@/generated/prisma/client";
type Filter={from:string;to:string;cashier?:string;method?:string};
const date=z.iso.date();
export function reportFilter(raw:Filter){
 const from=date.parse(raw.from),to=date.parse(raw.to);
 const days=(Date.parse(to)-Date.parse(from))/86400000;
 if(days<0||days>365)throw Error("Rentang tanggal maksimal 366 hari.");
 return {from,to,cashier:raw.cashier?z.uuid().parse(raw.cashier):undefined,method:raw.method?z.uuid().parse(raw.method):undefined};
}
export function report(token:string|undefined,raw:Filter,exportRows=false){
 const f=reportFilter(raw);
 return tenantTask(token,{owner:true},async(tx,a)=>{
  const t=a.tenant_id;
  const [outlet]=await tx.$queryRaw<{timezone:string}[]>`SELECT timezone FROM outlets WHERE id=${t}::uuid`;
  const tz=outlet.timezone;
  const condition=Prisma.sql`o.tenant_id=${t}::uuid AND o.status='PAID' AND o.paid_at>=(${f.from}::date::timestamp AT TIME ZONE ${tz}) AND o.paid_at<((${f.to}::date+1)::timestamp AT TIME ZONE ${tz}) AND (${f.cashier??null}::uuid IS NULL OR o.paid_by=${f.cashier??null}::uuid) AND (${f.method??null}::uuid IS NULL OR o.method_id=${f.method??null}::uuid)`;
  const [summary]=await tx.$queryRaw<{count:bigint;subtotal:bigint;service:bigint;tax:bigint;total:bigint}[]>`SELECT count(*) AS count,coalesce(sum(o.subtotal),0)::bigint AS subtotal,coalesce(sum(o.service_fee),0)::bigint AS service,coalesce(sum(o.tax),0)::bigint AS tax,coalesce(sum(o.total),0)::bigint AS total FROM orders o WHERE ${condition}`;
  const [trend,items,methods,cashiers,hours,filterCashiers,filterMethods]=await Promise.all([
   tx.$queryRaw<{name:string;value:bigint}[]>`SELECT to_char(o.paid_at AT TIME ZONE ${tz},'YYYY-MM-DD') AS name,sum(o.total)::bigint AS value FROM orders o WHERE ${condition} GROUP BY 1 ORDER BY 1`,
   tx.$queryRaw<{name:string;value:bigint}[]>`SELECT l.menu_name AS name,sum(l.quantity)::bigint AS value FROM orders o JOIN order_lines l ON l.tenant_id=o.tenant_id AND l.order_id=o.id WHERE ${condition} GROUP BY 1 ORDER BY 2 DESC,1 LIMIT 30`,
   tx.$queryRaw<{name:string;value:bigint}[]>`SELECT o.method_name AS name,sum(o.total)::bigint AS value FROM orders o WHERE ${condition} GROUP BY 1 ORDER BY 2 DESC`,
   tx.$queryRaw<{name:string;value:bigint}[]>`SELECT a.username AS name,sum(o.total)::bigint AS value FROM orders o JOIN accounts a ON a.id=o.paid_by AND a.tenant_id=o.tenant_id WHERE ${condition} GROUP BY 1 ORDER BY 2 DESC`,
   tx.$queryRaw<{name:string;value:bigint}[]>`SELECT to_char(o.paid_at AT TIME ZONE ${tz},'HH24:00') AS name,count(*) AS value FROM orders o WHERE ${condition} GROUP BY 1 ORDER BY 2 DESC,1`,
   tx.$queryRaw<{id:string;name:string}[]>`SELECT id,username AS name FROM accounts WHERE tenant_id=${t}::uuid AND role IN ('OWNER','CASHIER') ORDER BY username`,
   tx.paymentMethod.findMany({where:{tenant_id:t},select:{id:true,name:true},orderBy:{name:"asc"}}),
  ]);
  const rows=exportRows?await tx.$queryRaw<{number:bigint;date:string;table_name:string;cashier:string;method_name:string;subtotal:bigint;service_fee:bigint;tax:bigint;total:bigint}[]>`SELECT o.number,to_char(o.paid_at AT TIME ZONE ${tz},'YYYY-MM-DD HH24:MI:SS') AS date,o.table_name,a.username AS cashier,o.method_name,o.subtotal,o.service_fee,o.tax,o.total FROM orders o JOIN accounts a ON a.id=o.paid_by AND a.tenant_id=o.tenant_id WHERE ${condition} ORDER BY o.paid_at DESC LIMIT 5001`:[];
  if(rows.length>5000)throw Error("Perkecil rentang ekspor.");
  return {summary,trend,items,methods,cashiers,hours,filterCashiers,filterMethods,rows};
 });
}
export async function defaultReportDates(token:string|undefined){
 return tenantTask(token,{owner:true},async(tx,a)=>{
  const [r]=await tx.$queryRaw<{from:string;to:string}[]>`SELECT to_char(date_trunc('month',now() AT TIME ZONE timezone),'YYYY-MM-DD') AS "from",to_char(now() AT TIME ZONE timezone,'YYYY-MM-DD') AS "to" FROM outlets WHERE id=${a.tenant_id}::uuid`;
  return r;
 });
}

export function reportTotal(token:string|undefined,raw:Filter){
 const f=reportFilter(raw);
 return tenantTask(token,{owner:true},async(tx,a)=>{
  const [outlet]=await tx.$queryRaw<{timezone:string}[]>`SELECT timezone FROM outlets WHERE id=${a.tenant_id}::uuid`;
  const [row]=await tx.$queryRaw<{total:bigint}[]>`SELECT coalesce(sum(total),0)::bigint AS total FROM orders WHERE tenant_id=${a.tenant_id}::uuid AND status='PAID' AND paid_at>=(${f.from}::date::timestamp AT TIME ZONE ${outlet.timezone}) AND paid_at<((${f.to}::date+1)::timestamp AT TIME ZONE ${outlet.timezone}) AND (${f.cashier??null}::uuid IS NULL OR paid_by=${f.cashier??null}::uuid) AND (${f.method??null}::uuid IS NULL OR method_id=${f.method??null}::uuid)`;
  return row.total;
 });
}
