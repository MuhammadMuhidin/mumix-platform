import { requireTable } from "./table";

// Resolve access before Next.js streams this route's loading state.
export default async function Access({ children, params }: LayoutProps<"/dashboard/manage/qr/[id]">) {
  await requireTable((await params).id);
  return children;
}
