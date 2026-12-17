import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { AccessDenied } from "@/modules/auth/guards";
import { orderDetail } from "@/modules/payment/service";
import { requirePage, sessionToken } from "@/shared/page-auth";

export const requireOrder = cache(async (id: string, mode: "detail" | "edit" | "print") => {
  const actor = await requirePage();
  if (mode === "edit" && !actor.entitled) redirect("/dashboard");
  if (!z.uuid().safeParse(id).success) notFound();
  const token = await sessionToken("customer");
  const detail = await orderDetail(token, id).catch(error => {
    if (error instanceof AccessDenied) notFound();
    throw error;
  });
  const { order } = detail;
  if (mode === "print" && order.status !== "PAID") notFound();
  if (mode === "edit" && (order.status !== "PENDING" || order.payment_started_at)) notFound();
  return detail;
});
