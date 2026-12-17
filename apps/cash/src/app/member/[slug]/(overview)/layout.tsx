import { currentPortal } from "@/app/portal/server";

// Resolve visibility before the page loading boundary can commit HTTP 200.
export default async function Access({ children, params }: LayoutProps<"/member/[slug]">) {
  const { slug } = await params;
  await currentPortal(slug);
  return children;
}
