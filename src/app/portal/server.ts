import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { publicPortal } from "@/modules/transparency/service";
import { clientAddress } from "@/shared/rate-limit";
import { Fault } from "@/shared/errors";
import type { PeriodQuery } from "@/modules/report/period";

export async function memberPortal(slug: string, query?: PeriodQuery) {
  try {
    return await publicPortal(slug, clientAddress(await headers()), query);
  } catch (error) {
    if (error instanceof Fault && error.status === 404) notFound();
    throw error;
  }
}
