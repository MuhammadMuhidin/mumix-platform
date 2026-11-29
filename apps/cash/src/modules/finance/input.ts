import { z } from "zod";

export const rupiah = z
  .string()
  .regex(/^[1-9][0-9]{0,18}$/)
  .refine((s) => s.length < 19 || s <= "9223372036854775807");
export const businessDate = z.iso.date().refine((s) => s >= "0001-01-01");
const id = z.uuid();
const name = z.string().trim().min(1).max(100);
const code = z.string().trim().min(1).max(40);
const note = z.string().trim().min(1).max(500);
const direction = z.enum(["INCOME", "EXPENSE"]);
const key = id;
export const monthKey = z
  .string()
  .regex(/^[0-9]{4}-(0[1-9]|1[0-2])$/)
  .refine((s) => s >= "0001-01");
function monthIndex(s: string) {
  return Number(s.slice(0, 4)) * 12 + Number(s.slice(5));
}
export const financeInput = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("PAY"),
    key,
    invoiceIds: z
      .array(id.transform((s) => s.toLowerCase()))
      .min(1)
      .max(50)
      .refine((ids) => new Set(ids).size === ids.length)
      .transform((ids) => ids.sort()),
    date: businessDate,
    method: z.enum(["CASH", "TRANSFER"]),
  }),
  z.strictObject({
    action: z.literal("BULK_PAY"),
    key,
    invoiceIds: z
      .array(id.transform((s) => s.toLowerCase()))
      .min(1)
      .max(50)
      .refine((ids) => new Set(ids).size === ids.length)
      .transform((ids) => ids.sort()),
    date: businessDate,
    method: z.enum(["CASH", "TRANSFER"]),
  }),
  z.strictObject({
    action: z.literal("APPROVE_PROOF"),
    key,
    id,
    date: businessDate,
  }),
  z.strictObject({ action: z.literal("BOOK"), key, id }),
  z.strictObject({ action: z.literal("CANCEL_BOOKING"), key, id }),
  z.strictObject({ action: z.literal("VOID_INVOICE"), key, id }),
  z.strictObject({ action: z.literal("REISSUE_INVOICE"), key, id, rateId: id }),
  z.strictObject({ action: z.literal("REJECT_PROOF"), key, id, note }),
  z.strictObject({
    action: z.literal("REVERSE_PAYMENT"),
    key,
    id,
    date: businessDate,
    note,
  }),
  z.strictObject({ action: z.enum(["ISSUE_TOKEN", "REVOKE_TOKEN"]), key, id }),
  z.strictObject({
    action: z.literal("MEMBER"),
    key,
    code,
    name,
    joinedOn: businessDate,
  }),
  z.strictObject({ action: z.literal("EDIT_MEMBER"), key, id, code, name }),
  z.strictObject({
    action: z.enum(["LEAVE", "REJOIN"]),
    key,
    id,
    date: businessDate,
  }),
  z.strictObject({ action: z.literal("CATEGORY"), key, direction, name }),
  z.strictObject({
    action: z.literal("EDIT_CATEGORY"),
    key,
    id,
    name,
    archived: z.boolean(),
  }),
  z.strictObject({
    action: z.literal("OPENING"),
    key,
    date: businessDate,
    amount: rupiah,
    note,
  }),
  z.strictObject({
    action: z.literal("DIRECT"),
    key,
    categoryId: id,
    date: businessDate,
    amount: rupiah,
    note,
  }),
  z.strictObject({
    action: z.literal("REVERSE"),
    key,
    id,
    date: businessDate,
    note,
  }),
  z.strictObject({
    action: z.literal("CONTRIBUTION"),
    key,
    name,
    recurrence: z.enum(["MONTHLY", "ONCE"]),
    firstDue: businessDate,
    amount: rupiah,
  }),
  z.strictObject({
    action: z.literal("RATE"),
    key,
    id,
    validFrom: businessDate,
    amount: rupiah,
  }),
  z
    .strictObject({
      action: z.literal("GENERATE"),
      key,
      id,
      period: monthKey,
      through: monthKey.optional(),
    })
    .refine(
      (s) =>
        !s.through ||
        (s.through >= s.period &&
          monthIndex(s.through) - monthIndex(s.period) < 12),
    ),
]);
export type FinanceCommand = z.infer<typeof financeInput>;
export const views = [
  "ledger",
  "members",
  "categories",
  "contributions",
  "rates",
  "invoices",
  "activity",
  "payments",
  "proofs",
  "bookings",
] as const;
export type FinanceView = (typeof views)[number];
export const listInput = z.strictObject({
  view: z.enum(views),
  page: z.coerce.number().int().min(1).max(100000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(15),
  q: z.string().trim().max(100).default(""),
  filter: z.string().max(24).default(""),
  sort: z.enum(["asc", "desc"]).default("desc"),
  period: z.union([z.literal(""), monthKey]).default(""),
});
export function formatMoney(amount: string) {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(BigInt(amount));
}
