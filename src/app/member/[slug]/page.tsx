import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { publicPortal } from "@/modules/transparency/service";
import { clientAddress } from "@/shared/rate-limit";
import { Fault } from "@/shared/errors";
export const metadata = { robots: { index: false, follow: false } };
export default async function Member({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const p = await publicPortal(slug, clientAddress(await headers())).catch(
    (e) => {
      if (e instanceof Fault && e.status === 404) notFound();
      throw e;
    },
  );
  return (
    <>
      <p>Portal transparansi</p>
      <h1>{p.name}</h1>
      <p>/member/{p.slug}</p>
    </>
  );
}
