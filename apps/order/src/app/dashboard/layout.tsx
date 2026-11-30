import "./owner.css";
import {redirect} from "next/navigation";
import {requirePage} from "@/shared/page-auth";
import Workspace from "../components/workspace";
export default async function DashboardLayout({children}:{children:React.ReactNode}){
 const actor=await requirePage();
 if(actor.role==="ADMIN")redirect("/admin");
 return <Workspace role={actor.role} entitled={actor.entitled}>{children}</Workspace>;
}
