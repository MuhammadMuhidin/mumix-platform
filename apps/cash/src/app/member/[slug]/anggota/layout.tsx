import { notFound } from "next/navigation";
import { currentPortal } from "@/app/portal/server";

// Resolve visibility before the page loading boundary can commit HTTP 200.
export default async function Access({ children, params }: LayoutProps<"/member/[slug]/anggota">) {
  const { slug } = await params;
  if (!(await currentPortal(slug)).memberDetails) notFound();
  return children;
}
