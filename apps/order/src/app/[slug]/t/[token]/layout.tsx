import { tableCatalog } from "./catalog";

// Reject a rotated QR before streaming the menu loading state.
export default async function TableAccess({ children, params }: LayoutProps<"/[slug]/t/[token]">) {
  const { slug, token } = await params;
  await tableCatalog(slug, token);
  return children;
}
