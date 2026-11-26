import { portalDto } from "./dto";
import { db } from "@/shared/db";
import { limit } from "@/shared/rate-limit";
import { missing } from "@/shared/errors";
import { canonicalSlug } from "@/modules/tenant/service";
export async function publicPortal(slug: string, ip: string) {
  await limit("public", "portal", ip, 180, 60);
  if (!canonicalSlug.safeParse(slug).success) throw missing();
  const [p] = await db("public").$queryRaw<
    { name: string; slug: string }[]
  >`SELECT name,slug FROM portal_for_slug(${slug})`;
  if (!p) throw missing();
  return portalDto(p.name, p.slug);
}
export function publicPlans() {
  return db("public").$queryRaw<
    { name: string; days: number; price: string }[]
  >`SELECT * FROM published_plans()`;
}
