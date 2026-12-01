import { z } from "zod";
import { mutation } from "@/shared/http";
import { clientAddress } from "@/shared/rate-limit";
import { emailSchema } from "@/modules/customer-admin/service";
import { login } from "@/modules/auth/service";
import { sessionResponse } from "@/modules/auth/response";
export const POST = mutation(
  z.strictObject({ email: emailSchema, password: z.string().min(1).max(256) }),
  async ({ req, token }, i) => {
    const session = await login(
      i.email,
      i.password,
      clientAddress(req.headers),
      token,
    );
    return sessionResponse(session.role, session.token, session.mustChangePassword);
  },
);
