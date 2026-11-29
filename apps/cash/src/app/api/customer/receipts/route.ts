import { NextResponse } from "next/server";
import { z } from "zod";
import { boundedBody, endpoint, verifyOrigin } from "@/shared/http";
import {
  attachReceipt,
  readReceipt,
  receiptLimit,
} from "@/modules/finance/receipts";
import { customerTask } from "@/modules/auth/guards";
import { missing } from "@/shared/errors";
export const POST = endpoint(async ({ token, req, requestId }) => {
  verifyOrigin(req);
  const { entryId } = z
    .strictObject({ entryId: z.uuid() })
    .parse(Object.fromEntries(req.nextUrl.searchParams));
  await customerTask(token, true, async (tx, ctx) => {
    if (
      !(await tx.ledger_entries.findFirst({
        where: { tenant_id: ctx.tenantId, id: entryId },
        select: { id: true },
      }))
    )
      throw missing();
  });
  return attachReceipt(
    token,
    entryId,
    requestId,
    req.headers.get("content-type") ?? "",
    await boundedBody(req, receiptLimit),
    req.headers.get("X-Replace-Pending") === "yes",
  );
});
export const GET = endpoint(async ({ token, req }) => {
  const { id } = z
    .strictObject({ id: z.uuid() })
    .parse(Object.fromEntries(req.nextUrl.searchParams));
  const bytes = await readReceipt(token, id);
  return new NextResponse(new Uint8Array(bytes), {
    headers: {
      "Content-Type": "image/jpeg",
      "Content-Disposition": 'attachment; filename="bukti-transaksi.jpg"',
      "X-Content-Type-Options": "nosniff",
    },
  });
});
