import { NextResponse } from "next/server";
import { endpoint } from "@/shared/http";
import { dashboard } from "@/modules/tenant/service";
export const GET = endpoint(async ({ token }) =>
  NextResponse.json(await dashboard(token), {
    headers: {
      "Content-Disposition": 'attachment; filename="identitas-kas.json"',
    },
  }),
);
