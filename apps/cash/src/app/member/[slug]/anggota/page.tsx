import { notFound } from "next/navigation";
import Link from "next/link";
import { currentPortal } from "@/app/portal/server";
import { MemberDirectory } from "@/app/portal/member-directory";
export const metadata={robots:{index:false,follow:false}};
export default async function Members({params}:PageProps<"/member/[slug]/anggota">){
 const {slug}=await params;
 const portal=await currentPortal(slug);
 if(!portal.memberDetails) notFound();
 return <div className="portal cash-public-members"><Link className="cash-public-back" prefetch={false} href={"/member/"+slug}>← Kembali ke portal</Link>
 <div className="cash-public-hero"><span>Transparansi kas</span><h1>Status pembayaran anggota</h1><p>{portal.name}</p><small>Cari tagihan berdasarkan anggota atau periode.</small></div><MemberDirectory slug={slug} selfService={!!portal.selfService}/></div>;
}
