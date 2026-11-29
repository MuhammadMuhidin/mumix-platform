import { z } from "zod";
import { customerTask, ownProfile } from "@/modules/auth/guards";
import { tenantEvent } from "@/modules/audit/service";
import { conflict, Fault, missing } from "@/shared/errors";
import { digest } from "@/modules/auth/secrets";
export const canonicalSlug = z
  .string()
  .min(3)
  .max(50)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
export const visibilityInput = z.strictObject({
  show_balance: z.boolean(),
  show_movements: z.boolean(),
  show_transactions: z.boolean(),
  show_contributions: z.boolean(),
  show_payment_status: z.boolean(),
  show_reports: z.boolean(),
  allow_proofs: z.boolean(),
  show_member_details: z.boolean().optional(),
});
type VisibilityField = keyof z.infer<typeof visibilityInput>;
const visibilityFields = Object.keys(visibilityInput.shape) as VisibilityField[];
function visibilityVersion(settings: Partial<Record<VisibilityField, boolean | null>> & { status: string; self_service_proofs?: boolean }) {
  return digest(JSON.stringify([settings.status, settings.self_service_proofs, ...visibilityFields.map((field) => settings[field])]));
}
export const portalInput = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("SAVE"),
    profileId: z.uuid().optional(),
    name: z.string().trim().min(1).max(100),
    slug: canonicalSlug,
  }),
  z.strictObject({
    action: z.literal("VISIBILITY"),
    profileId: z.uuid(),
    expectedVisibility: z.string().regex(/^[a-f0-9]{64}$/),
    visibility: visibilityInput,
  }),
  z.strictObject({
    action: z.literal("PUBLIC_ENTRY"),
    entryId: z.uuid(),
    visible: z.boolean(),
    description: z.string().trim().max(200).optional(),
  }),
  z.strictObject({
    action: z.enum(["PUBLISH", "ARCHIVE"]),
    profileId: z.uuid(),
  }),
]);
export function dashboard(token: string | undefined) {
  return customerTask(token, false, async (tx, ctx) => {
    const p = await tx.profile.findUnique({
      where: { tenant_id: ctx.tenantId },
      select: { id: true, name: true, status: true },
    });
    const s = await tx.slug.findFirst({
      where: { tenant_id: ctx.tenantId, retired: false },
      select: { slug: true, locked_at: true },
    });
    return {
      entitlement: ctx.state,
      profile: p && { ...p, slug: s?.slug ?? "", locked: !!s?.locked_at },
    };
  });
}
export function availability(token: string | undefined, slug: string) {
  return customerTask(token, false, async (tx, ctx) => {
    const current = await tx.slug.findFirst({
      where: { tenant_id: ctx.tenantId, slug, retired: false },
    });
    const [result] = await tx.$queryRaw<
      { available: boolean }[]
    >`SELECT slug_available(${slug}) AS available`;
    return { available: !!current || result.available };
  });
}
export function changePortal(
  token: string | undefined,
  input: z.infer<typeof portalInput>,
  requestId: string,
) {
  return customerTask(token, true, async (tx, ctx) => {
    if (input.action === "PUBLIC_ENTRY") {
      const t = ctx.tenantId;
      const profile = await tx.profile.findUnique({
        where: { tenant_id: t },
        select: { id: true, status: true },
      });
      if (!profile || profile.status === "ARCHIVED") throw missing();
      const [entry] = await tx.$queryRaw<{ entry_id: string }[]>`
        INSERT INTO public_entries (tenant_id,entry_id,visible,description)
        SELECT tenant_id,id,${input.visible},coalesce(${input.description ?? null}::text,'') FROM ledger_entries WHERE tenant_id=${t}::uuid AND id=${input.entryId}::uuid
        ON CONFLICT (tenant_id,entry_id) DO UPDATE SET visible=excluded.visible,description=coalesce(${input.description ?? null}::text,public_entries.description)
        RETURNING entry_id`;
      if (!entry) throw missing();
      await tx.tenantAudit.create({
        data: {
          actor_id: ctx.userId,
          tenant_id: t,
          resource_id: entry.entry_id,
          action: input.visible ? "PORTAL_ENTRY_SHARED" : "PORTAL_ENTRY_HIDDEN",
          request_id: requestId,
        },
      });
      return { id: entry.entry_id };
    }
    let profile = input.profileId
      ? await ownProfile(tx, ctx, input.profileId)
      : null;
    if (profile?.status === "ARCHIVED") throw conflict();
    if (input.action === "VISIBILITY") {
      if (!profile) throw missing();
      if (input.expectedVisibility !== visibilityVersion(profile)) {
        throw new Fault(409, "Visibilitas sudah berubah. Muat ulang pengaturan sebelum menyimpan.");
      }
      await tx.profile.update({
        where: { tenant_id_id: { tenant_id: ctx.tenantId, id: profile.id } },
        data: { ...input.visibility, self_service_proofs: input.visibility.allow_proofs },
        select: { id: true },
      });
      await tenantEvent(tx, ctx, "PORTAL_VISIBILITY", profile.id, requestId);
      return {
        id: profile.id,
        status: profile.status,
        visibilityVersion: visibilityVersion({ ...profile, ...input.visibility, self_service_proofs: input.visibility.allow_proofs }),
      };
    }
    const current = await tx.slug.findFirst({
      where: { tenant_id: ctx.tenantId, retired: false },
    });
    if (input.action === "SAVE") {
      if (
        !profile &&
        (await tx.profile.count({ where: { tenant_id: ctx.tenantId } }))
      )
        throw conflict();
      const [rule] = await tx.$queryRaw<
        { ok: boolean }[]
      >`SELECT valid_slug(${input.slug}) AS ok`;
      if (!rule.ok) throw new Fault(400, "Slug tidak diizinkan.");
      if (current?.slug !== input.slug) {
        if (current?.locked_at) throw conflict();
        if (current)
          await tx.slug.updateMany({
            where: { slug: current.slug, tenant_id: ctx.tenantId },
            data: { retired: true },
          });
        await tx.slug.create({
          data: { slug: input.slug, tenant_id: ctx.tenantId },
        });
      }
      profile = profile
        ? await tx.profile.update({
            where: {
              tenant_id_id: { tenant_id: ctx.tenantId, id: profile.id },
            },
            data: { name: input.name },
          })
        : await tx.profile.create({
            data: { tenant_id: ctx.tenantId, name: input.name },
          });
    } else {
      if (!current || !profile) throw conflict();
      if (input.action === "PUBLISH") {
        if (profile.status !== "DRAFT") throw conflict();
        await tx.slug.updateMany({
          where: { tenant_id: ctx.tenantId, slug: current.slug },
          data: { locked_at: new Date() },
        });
      }
      profile = await tx.profile.update({
        where: { tenant_id_id: { tenant_id: ctx.tenantId, id: profile.id } },
        data: { status: input.action === "PUBLISH" ? "PUBLISHED" : "ARCHIVED" },
      });
    }
    await tenantEvent(tx, ctx, "PORTAL_" + input.action, profile.id, requestId);
    return { id: profile.id, status: profile.status };
  });
}

export function portalSettings(token: string | undefined) {
  return customerTask(token, false, async (tx, ctx) => {
    const profile = await tx.profile.findUnique({
      where: { tenant_id: ctx.tenantId },
      select: {
        id: true,
        status: true,
        show_balance: true,
        show_movements: true,
        show_transactions: true,
        show_contributions: true,
        show_payment_status: true,
        show_reports: true,
        allow_proofs: true,
        self_service_proofs: true,
        show_member_details: true,
      },
    });
    return profile && { ...profile, visibilityVersion: visibilityVersion(profile) };
  });
}
