import {tenantTask} from "@/modules/auth/guards";
import {isOpen} from "@/modules/tenant/hours";
export function ownerOverview(token:string|undefined){
 return tenantTask(token,{owner:true},async(tx,a)=>{
  const t=a.tenant_id;
  await tx.$queryRaw`SELECT expire_pending(${t}::uuid)`;
  const [outlet]=await tx.$queryRaw<{timezone:string;today:string;weekday:number;minute:number}[]>`SELECT timezone,to_char(now() AT TIME ZONE timezone,'YYYY-MM-DD') AS today,extract(dow from now() AT TIME ZONE timezone)::int AS weekday,(extract(hour from now() AT TIME ZONE timezone)*60+extract(minute from now() AT TIME ZONE timezone))::int AS minute FROM outlets WHERE id=${t}::uuid`;
  const condition={tenant_id:t,status:"PAID" as const};
  const [summary,items,pending,tables,settings,hours]=await Promise.all([
   tx.$queryRaw<{count:bigint;total:bigint}[]>`SELECT count(*) AS count,coalesce(sum(total),0)::bigint AS total FROM orders WHERE tenant_id=${t}::uuid AND status='PAID' AND paid_at>=(${outlet.today}::date::timestamp AT TIME ZONE ${outlet.timezone}) AND paid_at<((${outlet.today}::date+1)::timestamp AT TIME ZONE ${outlet.timezone})`,
   tx.$queryRaw<{name:string;value:bigint}[]>`SELECT l.menu_name AS name,sum(l.quantity)::bigint AS value FROM orders o JOIN order_lines l ON l.tenant_id=o.tenant_id AND l.order_id=o.id WHERE o.tenant_id=${t}::uuid AND o.status='PAID' AND o.paid_at>=(${outlet.today}::date::timestamp AT TIME ZONE ${outlet.timezone}) AND o.paid_at<((${outlet.today}::date+1)::timestamp AT TIME ZONE ${outlet.timezone}) GROUP BY 1 ORDER BY 2 DESC,1 LIMIT 5`,
   tx.order.count({where:{...condition,status:"PENDING",...(!a.entitled?{payment_started_at:{not:null}}:{})}}),
   tx.diningTable.count({where:{tenant_id:t,active:true,archived_at:null}}),
   tx.outletSettings.findUniqueOrThrow({where:{tenant_id:t}}),
   tx.openingHours.findMany({where:{tenant_id:t}})
  ]);
  return {summary:summary[0],items,pending,tables,open:a.entitled&&isOpen(hours.map(h=>({weekday:h.weekday,openMinute:h.open_minute,closeMinute:h.close_minute,allDay:h.all_day})),outlet.weekday,outlet.minute,settings.paused)};
 });
}
