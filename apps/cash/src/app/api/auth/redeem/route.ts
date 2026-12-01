import { z } from "zod";
import { mutation } from "@/shared/http";
import { clientAddress } from "@/shared/rate-limit";
import { redeem } from "@/modules/auth/service";
import { tokenPattern } from "@/modules/auth/secrets";
import { sessionResponse } from "@/modules/auth/response";
export const POST = mutation(
  z.strictObject({
    credential: z.string().regex(tokenPattern),
    password: z.string().min(15).max(128),
    confirmation: z.string().min(15).max(128),
  }).refine(i=>i.password===i.confirmation),
  async ({ req, requestId }, i) => {
    const s = await redeem(
      i.credential,
      i.password,
      clientAddress(req.headers),
      requestId,
    );
    return sessionResponse(s.role, s.token);
  },
);
