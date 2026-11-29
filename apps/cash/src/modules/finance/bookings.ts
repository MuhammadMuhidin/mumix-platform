import type { Tx } from "@/shared/db";
import type { TenantContext } from "@/modules/auth/guards";
import type { FinanceCommand } from "./input";
import { conflict } from "@/shared/errors";
export async function changeBooking(tx: Tx,ctx: TenantContext,input: Extract<FinanceCommand,{action:"BOOK"|"CANCEL_BOOKING"}>,requestId:string) {
 const t=ctx.tenantId;
 const rows = input.action==="BOOK"
 ? await tx.$queryRaw<{id:string}[]>`
   INSERT INTO invoice_bookings(tenant_id,invoice_id)
   SELECT i.tenant_id,i.id FROM invoices i
   WHERE i.tenant_id=${t}::uuid AND i.id=${input.id}::uuid AND i.paid_by IS NULL AND i.voided_at IS NULL
     AND i.due_on>(clock_timestamp() AT TIME ZONE coalesce((SELECT timezone FROM profiles WHERE tenant_id=i.tenant_id),'Asia/Jakarta'))::date
   ON CONFLICT (tenant_id,invoice_id) WHERE cancelled_at IS NULL DO NOTHING RETURNING id`
 : await tx.$queryRaw<{id:string}[]>`
   UPDATE invoice_bookings b SET cancelled_at=clock_timestamp()
   FROM invoices i WHERE b.tenant_id=${t}::uuid AND b.id=${input.id}::uuid AND b.cancelled_at IS NULL
   AND (i.tenant_id,i.id)=(b.tenant_id,b.invoice_id) AND i.paid_by IS NULL AND i.voided_at IS NULL
   RETURNING b.id`;
 if (!rows[0]) throw conflict();
 await tx.tenantAudit.create({data:{actor_id:ctx.userId,tenant_id:t,resource_id:rows[0].id,action:input.action==="BOOK"?"BOOKING_CREATED":"BOOKING_CANCELLED",request_id:requestId}});
 return rows[0];
}
