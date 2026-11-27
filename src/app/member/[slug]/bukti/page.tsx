import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { publicPortal } from "@/modules/transparency/service";
import { clientAddress } from "@/shared/rate-limit";
import { Fault } from "@/shared/errors";
import { Upload } from "@/app/dashboard/upload";

export const metadata = { robots: { index: false, follow: false } };
export default async function ProofPage({
  params,
}: PageProps<"/member/[slug]/bukti">) {
  const { slug } = await params;
  const portal = await publicPortal(slug, clientAddress(await headers())).catch(
    (e) => {
      if (e instanceof Fault && e.status === 404) notFound();
      throw e;
    },
  );
  return (
    <>
      <h1>Kirim bukti pembayaran</h1>
      <p>{portal.name}</p>
      <Upload slug={portal.slug} />
    </>
  );
}
