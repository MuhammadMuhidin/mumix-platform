import { requireOrder } from "../detail";

// Resolve access before Next.js streams this route's loading state.
export default async function Access({ children, params }: LayoutProps<"/dashboard/orders/[id]">) {
  await requireOrder((await params).id, "detail");
  return children;
}
