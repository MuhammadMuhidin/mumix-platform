import { notFound } from "next/navigation";
import Link from "next/link";
import { SelfServiceProof } from "@/app/portal/self-service";
import { Upload } from "@/app/dashboard/upload";
import { memberPortal } from "@/app/portal/server";

export const metadata = { robots: { index: false, follow: false } };
export default async function ProofPage({
  params,
}: PageProps<"/member/[slug]/bukti">) {
  const { slug } = await params;
  const portal = await memberPortal(slug);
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
        {portal.selfService ? <SelfServiceProof slug={portal.slug} /> : <>
          <p>Siapkan kode dari bendahara dan foto bukti pembayaran Anda. Bendahara akan memeriksa bukti yang dikirim.</p>
          <Upload slug={portal.slug} />
        </>}
      </section>
    </div>
  );
}
