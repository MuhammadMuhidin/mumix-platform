import { randomUUID } from "node:crypto";
import nodemailer from "nodemailer";
import { Prisma } from "@/generated/prisma/client";
import { platformEvent } from "@/modules/audit/service";
import { TRIAL_PLAN_ID } from "@/modules/subscription/trial";
import { config } from "@/shared/config";
import { db, type Tx } from "@/shared/db";
import { bindQueryParameters } from "@/shared/password-email/recovery.mjs";
import { normalizeEmail } from "@/shared/password-email/index.mjs";
import { createSignup } from "@/shared/password-email/signup.mjs";
import { digest, hashPassword, opaque, SESSION_SECONDS } from "./secrets";

const signupCore = createSignup<Tx, string>({
  product: "cash",
  origin: () => config().APP_ORIGIN,
  transaction: work => db("control").$transaction(work),
  query(tx, sql, values) {
    const { strings, parameters } = bindQueryParameters(sql, values);
    return tx.$queryRaw<Record<string, unknown>[]>(Prisma.sql(strings, ...parameters));
  },
  async emailTaken(tx, email) {
    return Boolean(await tx.account.findUnique({ where: { email }, select: { id: true } }));
  },
  hashPassword,
  requireName: false,
  maxEmailLength: 254,
  createTransport: nodemailer.createTransport,
  async createTrial(tx, { email, passwordHash, days }) {
    const account = await tx.account.create({
      data: {
        email,
        role: "CUSTOMER",
        password_hash: passwordHash,
        email_verified_at: new Date(),
        password_updated_at: new Date(),
        tenant: { create: {} },
      },
      select: { id: true, tenant: { select: { id: true } } },
    });

    if (!account.tenant) throw new Error("SIGNUP_TENANT_MISSING");
    const tenantId = account.tenant.id;
    const [subscription] = await tx.$queryRaw<{ starts_at: Date; ends_at: Date; started_exact: string; ended_exact: string }[]>`
      INSERT INTO subscriptions(tenant_id,plan_id,plan_name,days,price,starts_at,ends_at)
      VALUES(${tenantId}::uuid,${TRIAL_PLAN_ID}::uuid,'Uji coba',${days}::integer,0,
        statement_timestamp(),statement_timestamp()+make_interval(days=>${days}::integer))
      RETURNING starts_at,ends_at,starts_at::text AS started_exact,ends_at::text AS ended_exact`;
    const requestId = randomUUID();
    await tx.subscriptionEvent.create({
      data: {
        tenant_id: tenantId,
        actor_id: account.id,
        action: "ACTIVATE",
        request_id: requestId,
        snapshot: {
          planId: TRIAL_PLAN_ID,
          name: "Uji coba",
          days,
          price: "0",
          startsAt: subscription.starts_at.toISOString(),
          endsAt: subscription.ends_at.toISOString(),
        },
      },
    });

    await platformEvent(tx, account.id, "CUSTOMER_TRIAL_CREATED", account.id, requestId);
    const session = opaque();
    await tx.$executeRaw`INSERT INTO sessions(token_hash,user_id,expires_at)
      VALUES(${digest(session)},${account.id}::uuid,clock_timestamp()+(${SESSION_SECONDS}::integer*interval '1 second'))`;
    return { tenantId, session, startedAt: subscription.started_exact, endsAt: subscription.ended_exact };
  },
});

export const signup = {
  ...signupCore,
  async complete(input: Parameters<typeof signupCore.complete>[0], ip: string) {
    try {
      return await signupCore.complete(input, ip);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        const email = normalizeEmail(input.email);
        const existing = await db("control").account.findUnique({ where: { email }, select: { id: true } });
        if (existing) return { status: "invalid_code" as const };
      }
      throw error;
    }
  },
};
