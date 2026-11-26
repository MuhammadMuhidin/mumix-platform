import { z } from "zod";
import { customerTask, ownProfile } from "@/modules/auth/guards";
import { tenantEvent } from "@/modules/audit/service";
import { conflict, Fault } from "@/shared/errors";
export const canonicalSlug = z
  .string()
  .min(3)
  .max(50)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
export const portalInput = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("SAVE"),
    profileId: z.uuid().optional(),
    name: z.string().trim().min(1).max(100),
    slug: canonicalSlug,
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
    let profile = input.profileId
      ? await ownProfile(tx, ctx, input.profileId)
      : null;
    if (profile?.status === "ARCHIVED") throw conflict();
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
