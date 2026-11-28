import { z } from "zod";
import { businessDate, monthKey } from "@/modules/finance/input";
import { Fault } from "@/shared/errors";

const day = z.union([z.literal(""), businessDate]).optional();
export const periodInput = z
  .strictObject({
    month: z.union([z.literal(""), monthKey]).optional(),
    from: day,
    to: day,
  })
  .refine(
    ({ month, from, to }) => Boolean(from) === Boolean(to) && !(month && from),
  );

export type PeriodQuery = z.infer<typeof periodInput>;
export type Period = { from: string; to: string };

export function monthEnd(month: string) {
  const end = new Date(month + "-01T00:00:00Z");
  end.setUTCMonth(end.getUTCMonth() + 1, 0);
  return end.toISOString().slice(0, 10);
}

export function resolvePeriod(query: PeriodQuery, today: string): Period {
  const month = query.month || today.slice(0, 7);
  const from = query.from || month + "-01";
  const requestedEnd = query.to || monthEnd(month);
  const to = requestedEnd > today ? today : requestedEnd;
  if (
    from > to ||
    to > today ||
    Date.parse(to) - Date.parse(from) > 365 * 86400000
  )
    throw new Fault(
      400,
      "Pilih periode yang dimulai paling lambat hari ini dengan rentang efektif maksimal 366 hari. Tanggal akhir dipotong ke hari ini.",
    );
  return { from, to };
}

export function reportQuery(
  search: Record<string, string | string[] | undefined>,
) {
  return periodInput.safeParse({
    month: search.month,
    from: search.from,
    to: search.to,
  });
}
