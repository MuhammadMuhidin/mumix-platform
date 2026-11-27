import { NextResponse } from "next/server";
import { z } from "zod";
import { endpoint } from "@/shared/http";
import { readProof } from "@/modules/finance/proofs";

export const GET = endpoint(async ({ token, req }) => {
  const { id } = z
    .strictObject({ id: z.uuid() })
    .parse(Object.fromEntries(req.nextUrl.searchParams));
  return new NextResponse(new Uint8Array(await readProof(token, id)), {
    headers: {
      "Content-Type": "image/jpeg",
      "Content-Disposition": 'attachment; filename="bukti-iuran.jpg"',
      "X-Content-Type-Options": "nosniff",
    },
  });
});
