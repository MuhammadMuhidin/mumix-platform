import { PortalContent } from "@/app/portal/content";
import { currentPortal } from "@/app/portal/server";

export const metadata = { robots: { index: false, follow: false } };
export default async function Member({ params }: PageProps<"/member/[slug]">) {
  const { slug } = await params;
  return (
    <div className="portal">
      <PortalContent portal={await currentPortal(slug)} />
    </div>
  );
}
