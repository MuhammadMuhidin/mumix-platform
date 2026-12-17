import { cache } from "react";
import { notFound } from "next/navigation";
import { OrderNotFound, publicCatalog } from "@/modules/order/service";

export const tableCatalog = cache(async (slug: string, token: string) => {
  try {
    return await publicCatalog(slug, token);
  } catch (error) {
    if (error instanceof OrderNotFound) notFound();
    throw error;
  }
});
