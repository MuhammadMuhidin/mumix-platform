import { endpoint } from "@/shared/http";
import { publicPortal } from "@/modules/transparency/service";
import { clientAddress } from "@/shared/rate-limit";
export const GET = endpoint(({ req }) =>
  publicPortal(
    req.nextUrl.pathname.split("/").at(-1) ?? "",
    clientAddress(req.headers),
  ),
);
