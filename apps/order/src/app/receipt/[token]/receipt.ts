import { cache } from "react";
import { notFound } from "next/navigation";
import { OrderNotFound, publicReceipt } from "@/modules/order/service";

export const requireReceipt = cache(async (token: string) => {
  try {
    return await publicReceipt(token);
  } catch (error) {
    if (error instanceof OrderNotFound) notFound();
    throw error;
  }
});
