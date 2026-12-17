import { notFound } from "next/navigation";
import { currentReport } from "@/app/portal/server";

// Resolve visibility before the page loading boundary can commit HTTP 200.
export default async function Access({ children, params }: LayoutProps<"/member/[slug]/laporan">) {
  const { slug } = await params;
  if (!(await currentReport(slug)).period) notFound();
  return children;
}
