import { endpoint } from "@/shared/http";
import { missing } from "@/shared/errors";
import { clientAddress } from "@/shared/rate-limit";
import { publicPortal } from "@/modules/transparency/service";
import { periodInput } from "@/modules/report/period";
import { publicDocument } from "@/modules/report/document";
import { exportFormat, reportResponse } from "@/modules/report/export";

export const GET = endpoint(async ({ req }) => {
  const { format, ...period } = Object.fromEntries(req.nextUrl.searchParams);
  const slug = req.nextUrl.pathname.split("/").at(-2) ?? "";
  const portal = await publicPortal(
    slug,
    clientAddress(req.headers),
    periodInput.parse(period),
  );
  if (!portal.period) throw missing();
  return reportResponse(
    publicDocument({ ...portal, period: portal.period }),
    exportFormat.parse(format),
  );
});
