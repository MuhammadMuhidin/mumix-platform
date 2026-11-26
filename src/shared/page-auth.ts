import { cookies } from "next/headers";
import { redirect, forbidden } from "next/navigation";
import { SESSION } from "@/modules/auth/secrets";
import { Fault } from "./errors";
export async function protectedPage<T>(
  load: (token: string | undefined) => Promise<T>,
) {
  const token = (await cookies()).get(SESSION)?.value;
  try {
    return await load(token);
  } catch (e) {
    if (e instanceof Fault && e.status === 401) redirect("/login");
    if (e instanceof Fault && e.status === 403) forbidden();
    throw e;
  }
}
