import { notFound } from "next/navigation";
import Link from "next/link";
import { SelfServiceProof } from "@/app/portal/self-service";
import { currentPortal } from "@/app/portal/server";

export const metadata = { robots: { index: false, follow: false } };
export default async function ProofPage({
  params,
}: PageProps<"/member/[slug]/bukti">) {
  const { slug } = await params;
  const portal = await currentPortal(slug);
  if (!portal.proof) notFound();
  return (
    <div className="portal">
      <Link href={`/member/${slug}`} prefetch={false}>
        Kembali ke portal
      </Link>
      <div className="page-heading">
        <h1>Kirim bukti pembayaran</h1>
        <p>{portal.name}</p>
      </div>
      <section>
        <SelfServiceProof slug={portal.slug} />
      </section>
    </div>
  );
}
