import { requireReceipt } from "./receipt";

// Resolve access before Next.js streams this route's loading state.
export default async function Access({ children, params }: LayoutProps<"/receipt/[token]">) {
  await requireReceipt((await params).token);
  return children;
}
