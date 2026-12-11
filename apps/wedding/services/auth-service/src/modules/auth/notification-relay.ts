import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@/generated/prisma/client';
import { z } from 'zod';

const eventSchema=z.strictObject({
  kind:z.enum(['invitation.assigned','invitation.published','invitation.reminder-7','invitation.reminder-1','invitation.expired']),
  orderId:z.uuid(),accountId:z.uuid(),deadline:z.iso.datetime().nullable(),validUntil:z.iso.datetime(),
});
const orderSchema=z.object({success:z.literal(true),data:z.object({
  id:z.uuid(),customerId:z.uuid(),status:z.enum(['ASSIGNED','LIVE','EXPIRED']),
})});

export function createWeddingNotificationRelay(prisma:PrismaClient,token:string,orderUrl:string,invitationUrl:string) {
  const credential=createHmac('sha256',token).update('mumix/wedding/system-notification/v1').digest('hex');
  const digest=(v:string)=>createHash('sha256').update(v).digest();
  const expected=digest('Bearer '+credential);

  async function validateJob(job:Record<string,unknown>) {
    if(typeof job.kind!=='string'||!job.kind.startsWith('invitation.')) return true;
    if(typeof job.subject_id!=='string'||!z.uuid().safeParse(job.subject_id).success) return false;
    const response=await fetch(new URL('/internal/orders/'+job.subject_id+'/status',orderUrl),{
      headers:{authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(1500),
    });
    if(!response.ok)throw new Error('NOTIFICATION_ORDER_UNAVAILABLE');
    const order=orderSchema.parse(await response.json()).data;
    if(order.id!==job.subject_id||order.customerId!==job.scope_id)return false;
    const status=job.kind==='invitation.assigned'?'ASSIGNED':job.kind==='invitation.expired'?'EXPIRED':'LIVE';
    if(order.status!==status)return false;
    if(status==='ASSIGNED')return true;
    const invitationResponse=await fetch(new URL('/internal/system-notifications/invitations/'+job.subject_id,invitationUrl),{
      headers:{authorization:'Bearer '+credential},redirect:'error',signal:AbortSignal.timeout(1500),
    });
    if(!invitationResponse.ok)throw new Error('NOTIFICATION_INVITATION_UNAVAILABLE');
    const invitation=z.object({success:z.literal(true),data:z.object({status:z.enum(['ASSIGNED','LIVE','EXPIRED']),deadline:z.iso.datetime().nullable()})}).parse(await invitationResponse.json()).data;
    if(invitation.status!==status||!invitation.deadline||!(job.deadline instanceof Date))return false;
    return Date.parse(invitation.deadline)===+job.deadline && (status==='EXPIRED'||+job.deadline>Date.now());
  }

  function register(app:FastifyInstance) {
    app.post('/internal/system-notifications',async(request,reply)=>{
      const authorization=request.headers.authorization;
      if(!authorization||!timingSafeEqual(expected,digest(authorization)))return reply.code(401).send({success:false});
      const input=eventSchema.safeParse(request.body);
      if(!input.success)return reply.code(400).send({success:false});
      const {kind,orderId,accountId}=input.data;
      const deadline=input.data.deadline===null?null:new Date(input.data.deadline);
      const validUntil=new Date(input.data.validUntil);
      const now=new Date();
      if(+validUntil>+now+24*3600000|| (kind==='invitation.assigned')!==(deadline===null))return reply.code(400).send({success:false});
      if(+validUntil<=+now)return reply.code(202).send({success:true});
      const key=createHash('sha256').update(JSON.stringify(['wedding',kind,accountId,orderId])).digest('hex');
      await prisma.$executeRaw`
        INSERT INTO notification_outbox(key,kind,scope,scope_id,subject_id,deadline,priority,attempt_at,valid_until)
        SELECT ${key},${kind},'account',id,${orderId}::uuid,${deadline}::timestamptz,${kind.includes('.reminder-')?20:10},${now}::timestamptz,${validUntil}::timestamptz
        FROM "User" WHERE id=${accountId}::uuid AND role='CUSTOMER' AND "deletedAt" IS NULL
        ON CONFLICT(key) DO NOTHING`;
      return reply.code(202).send({success:true});
    });
  }
  return {register,validateJob};
}
