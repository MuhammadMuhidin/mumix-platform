import { NextResponse } from "next/server";
import { endpoint } from "@/shared/http";
import { dashboard } from "@/modules/tenant/service";
import { periodInput } from "@/modules/report/period";
import { privateReport } from "@/modules/report/service";
import { privateDocument } from "@/modules/report/document";
import { exportFormat, reportResponse } from "@/modules/report/export";

export const GET = endpoint(async ({ token, req }) => {
  const query = Object.fromEntries(req.nextUrl.searchParams);
  if (query.format === undefined) {
    return NextResponse.json(await dashboard(token), {
      headers: {
        "Content-Disposition": 'attachment; filename="identitas-kas.json"',
      },
    });
  }
  const { format, ...period } = query;
  const report = await privateReport(token, periodInput.parse(period));
  return reportResponse(privateDocument(report), exportFormat.parse(format));
});
