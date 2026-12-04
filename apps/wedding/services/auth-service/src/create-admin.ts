import { readFileSync } from 'node:fs';
import { hash } from 'argon2';
import { z } from 'zod';
import { emailSchema, newPasswordSchema } from '@/shared/identity';
import { createPrisma } from '@/shared/prisma';

async function main() {
  const resetTotp=process.argv[2]==='reset-totp';
  const reset = process.argv[2] === 'reset'||resetTotp;
  if (process.argv.length > 2 && (!reset || process.argv.length !== 4 || process.stdin.isTTY)) throw new Error('Invalid operator command');
  const config = z.object({
    databaseUrl: z.url({ protocol: /^postgres(?:ql)?$/ }),
    email: emailSchema,
    password: newPasswordSchema,
  }).strict().safeParse({
    databaseUrl: process.env.DATABASE_URL,
    email: reset ? process.argv[3] : process.env.ADMIN_EMAIL,
    password: reset ? readFileSync(0, 'utf8') : process.env.ADMIN_PASSWORD,
  });

  if (!config.success) {
    console.error('Set DATABASE_URL, ADMIN_EMAIL, and ADMIN_PASSWORD (15 to 128 characters).');
    process.exitCode = 1;
    return;
  }

  const { databaseUrl, email, password } = config.data;
  const prisma = createPrisma(databaseUrl);
  try {
    if (reset) {
      const result = await prisma.user.updateMany({
        where: { email, role: 'ADMIN', deletedAt: null },
        data: { passwordHash: await hash(password), version: { increment: 1 }, ...(resetTotp?{totpSecret:null,totpLastCounter:BigInt(-1),totpRecoveryHashes:[],totpPendingSecret:null,totpPendingHash:null,totpPendingSessionHash:null,totpPendingExpires:null,totpChallengeHash:null,totpChallengeVersion:null,totpChallengeExpires:null,totpChallengeAttempts:0}:{}) },
      });
      if (result.count !== 1) throw new Error('Active admin not found');
      console.log('Password admin berhasil direset.');
      return;
    }
    const existing = await prisma.user.findUnique({
      where: { email },
      select: { role: true, deletedAt: true },
    });
    if (existing) {
      if (existing.role !== 'ADMIN' || existing.deletedAt !== null) {
        throw new Error('Email is already assigned to another account');
      }
      console.log('Admin account already exists.');
      return;
    }
    await prisma.user.create({ data: { email, passwordHash: await hash(password), role: 'ADMIN' } });
    console.log('Admin account created.');
  } finally {
    await prisma.$disconnect();
  }
}

void main().catch(() => {
  console.error('Admin operation failed. Check database connectivity, migrations, and email uniqueness.');
  process.exitCode = 1;
});
