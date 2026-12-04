import { readFileSync } from 'node:fs';
import { createPrisma } from '@/shared/prisma';
import { z } from 'zod';
import { emailSchema } from '@/shared/identity';
async function main() {
  const email = emailSchema.parse(process.argv[2]);
  const subject = z.string().trim().min(1).max(255).parse(readFileSync(0,'utf8'));
  const db = createPrisma(z.string().min(1).parse(process.env.DATABASE_URL));
  try {
    await db.$transaction(async tx => {
      const user = await tx.user.findUnique({where:{email},select:{id:true,role:true,deletedAt:true}});
      if (!user || user.role !== 'ADMIN' || user.deletedAt) throw new Error('Active admin required');
      const existing = await tx.adminSsoBinding.findUnique({where:{userId:user.id}});
      if (existing && (existing.issuer !== 'https://auth.mumix.biz.id/realms/mumix-admin' || existing.subject !== subject)) throw new Error('Different binding');
      if (existing || process.argv[3] === '--check') return;
      await tx.adminSsoBinding.create({data:{userId:user.id,issuer:'https://auth.mumix.biz.id/realms/mumix-admin',subject}});
      await tx.user.update({where:{id:user.id},data:{version:{increment:1},mustChangePassword:false,temporaryPasswordExpiresAt:null}});
    });
    console.log(process.argv[3] === '--check' ? 'Binding can be applied.' : 'Admin binding verified.');
  } finally { await db.$disconnect(); }
}
void main().catch(()=>{console.error('Admin binding failed');process.exitCode=1;});
