import {requirePage} from "@/shared/page-auth";
import Workspace from "../components/workspace";
export default async function AdminLayout({children}:{children:React.ReactNode}){
 const actor=await requirePage("ADMIN");
 return <Workspace role="ADMIN" entitled={actor.entitled}>{children}</Workspace>;
}
