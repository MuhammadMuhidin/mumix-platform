import { portalDto, type PublicRow, type Visibility } from "./dto";
import { db } from "@/shared/db";
import { limit } from "@/shared/rate-limit";
import { missing } from "@/shared/errors";
import { canonicalSlug } from "@/modules/tenant/service";
import { customerTask } from "@/modules/auth/guards";
import { localDate } from "@/modules/finance/queries";
import {
  monthEnd,
  resolvePeriod,
  type PeriodQuery,
} from "@/modules/report/period";

export async function publicPortal(
  slug: string,
  ip: string,
  query?: PeriodQuery,
) {
  await limit("public", "portal", ip, 180, 60);
  if (!canonicalSlug.safeParse(slug).success) throw missing();
  const from = query?.month ? query.month + "-01" : query?.from || null;
  const to = query?.month ? monthEnd(query.month) : query?.to || null;
  const [row] = await db("public").$queryRaw<PublicRow[]>`
    SELECT * FROM transparency_for_slug(${slug},${from}::date,${to}::date,${query !== undefined})`;
  if (!row) throw missing();
  const [flags] = await db("public").$queryRaw<{ self_service: boolean; member_details: boolean }[]>`
    SELECT self_service_enabled(${slug}) AS self_service,member_details_enabled(${slug}) AS member_details`;
  return { ...portalDto(row), ...(flags?.self_service && { selfService: true as const }), ...(flags?.member_details && { memberDetails: true as const }) };
}

export function previewPortal(
  token: string | undefined,
  proposed?: Visibility,
) {
  return customerTask(token, false, async (tx, ctx) => {
    if (ctx.state !== "ACTIVE") throw missing();
    const t = ctx.tenantId;
    const p = await tx.profile.findUnique({ where: { tenant_id: t } });
    const slug = await tx.slug.findFirst({
      where: { tenant_id: t, retired: false },
    });
    if (!p || !slug || p.status === "ARCHIVED") throw missing();
    const [{ asOf }] = await tx.$queryRaw<
      { asOf: Date }[]
    >`SELECT clock_timestamp() AS "asOf"`;
    const today = localDate(asOf, p.timezone);
    const { from, to } = resolvePeriod({}, today);
    const v = proposed ?? p;
    const flags = [
      v.show_balance,
      v.show_movements,
      v.show_transactions,
      v.show_contributions,
      v.show_payment_status,
    ];
    const [row] = await tx.$queryRaw<Pick<PublicRow, "proof" | "data">[]>`
      SELECT CASE WHEN ${flags.some(Boolean)} THEN transparency_snapshot(
        ${t}::uuid,${from}::date,${to}::date,${today}::date,${flags}::boolean[]) END AS data,
        coalesce(${v.allow_proofs}::boolean, EXISTS (
          SELECT FROM proof_tokens k JOIN invoices i ON (i.tenant_id,i.id)=(k.tenant_id,k.invoice_id)
          WHERE k.tenant_id=${t}::uuid AND k.revoked_at IS NULL AND k.expires_at>${asOf}
            AND i.paid_by IS NULL
        )) AS proof`;
    const result = portalDto({
      ...row,
      name: p.name,
      slug: slug.slug,
      timezone: p.timezone,
      asOf,
      from,
      to,
      reports: v.show_reports,
    });
    return { ...result, ...(v.allow_proofs && v.self_service_proofs && { selfService: true as const }), ...(v.show_member_details && { memberDetails: true as const }) };
  });
}

export function publicPlans() {
  return db("public").$queryRaw<
    { name: string; days: number; price: string; description: string }[]
  >`SELECT name,days,price,description FROM published_plan_details()`;
}
