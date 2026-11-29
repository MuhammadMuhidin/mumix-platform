import { notFound } from "next/navigation";
import Link from "next/link";
import { memberPortal } from "@/app/portal/server";
import { MemberDirectory } from "@/app/portal/member-directory";
export const metadata={robots:{index:false,follow:false}};
export default async function Members({params}:PageProps<"/member/[slug]/anggota">){
 const {slug}=await params;
 const portal=await memberPortal(slug);
 if(!portal.memberDetails) notFound();
 return <div className="portal"><Link prefetch={false} href={"/member/"+slug}>Kembali ke portal</Link>
 <h1>Status pembayaran anggota</h1><p>{portal.name}</p><MemberDirectory slug={slug} selfService={!!portal.selfService}/></div>;
}
