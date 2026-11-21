import { hash } from 'argon2';
import { z } from 'zod';
import { emailSchema, newPasswordSchema } from '@/shared/identity';
import { createPrisma } from '@/shared/prisma';

async function main() {
  const config = z.object({
    databaseUrl: z.url({ protocol: /^postgres(?:ql)?$/ }),
    email: emailSchema,
    password: newPasswordSchema,
  }).strict().safeParse({
    databaseUrl: process.env.DATABASE_URL,
    email: process.env.ADMIN_EMAIL,
    password: process.env.ADMIN_PASSWORD,
  });

  if (!config.success) {
    console.error('Set DATABASE_URL, ADMIN_EMAIL, and ADMIN_PASSWORD (12 to 128 characters).');
    process.exitCode = 1;
    return;
  }

  const { databaseUrl, email, password } = config.data;
  const prisma = createPrisma(databaseUrl);
  try {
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
  console.error('Admin creation failed. Check database connectivity, migrations, and email uniqueness.');
  process.exitCode = 1;
});
