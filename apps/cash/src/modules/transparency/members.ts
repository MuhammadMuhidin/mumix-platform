import { z } from "zod";
import { db } from "@/shared/db";
import { missing } from "@/shared/errors";
import { canonicalSlug } from "@/modules/tenant/service";
import { monthKey } from "@/modules/finance/input";

export const memberQuery = z.strictObject({
  month: z.union([monthKey,z.literal("")]).default(""),
  q: z.string().trim().max(100).default(""),
  overdue: z.boolean().default(false),
  page: z.number().int().min(1).max(1000).default(1),
});
export type MemberInvoice = {
  id: string; member_name: string; member_code: string; contribution: string; period: string;
  due_on: string; amount: string; status: string; received_on: string | null; timezone: string; asOf: Date;
};
export async function memberInvoices(slug: string, query: z.infer<typeof memberQuery>, invoice?: string) {
  if (!canonicalSlug.safeParse(slug).success) throw missing();
  const [flag] = await db("public").$queryRaw<{ enabled: boolean }[]>`SELECT member_details_enabled(${slug}) AS enabled`;
  if (!flag?.enabled) throw missing();
  const rows = await db("public").$queryRaw<MemberInvoice[]>`
    SELECT * FROM public_member_invoices(${slug},${query.month ? query.month+"-01" : null}::date,
    ${query.q},${query.overdue},${(query.page-1)*50}::int,${invoice ?? null}::uuid)`;
  return { rows: rows.slice(0,50), hasNext: rows.length>50 };
}
