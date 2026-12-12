import { z } from "zod";
import { mutation } from "@/shared/http";
import { clientAddress } from "@/shared/rate-limit";
import { emailSchema } from "@/modules/customer-admin/service";
import { sessionCookies } from "@/modules/auth/secrets";
import { login } from "@/modules/auth/service";
import { sessionResponse } from "@/modules/auth/response";
export const POST = mutation(
  z.strictObject({ area: z.enum(["admin","customer","auto"]).default("auto"), email: emailSchema, password: z.string().min(1).max(256) }),
  async ({ req }, i) => {
    const session = await login(
      i.email,
      i.password,
      clientAddress(req.headers),
      i.area,
      {admin:req.cookies.get(sessionCookies.admin)?.value,customer:req.cookies.get(sessionCookies.customer)?.value},
    );
    return sessionResponse(session.role, session.token, session.mustChangePassword);
  },
);
