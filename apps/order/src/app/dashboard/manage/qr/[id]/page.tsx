import {requireTable} from "./table";
import Link from "next/link";
import {qrMatrix} from "@/modules/table/qr";
import {config} from "@/shared/config";
import Print from "@/app/components/print";
export default async function TableQr({params}:{params:Promise<{id:string}>}){
 const {id}=await params;
 const row=await requireTable(id);
 const url=config().APP_ORIGIN+"/"+row.slug+"/t/"+row.qr_token;
 const matrix=qrMatrix(url),path=matrix.flatMap((r,y)=>r.flatMap((dark,x)=>dark?[`M${x+4} ${y+4}h1v1h-1z`]:[])).join("");
 return <><div className="no-print summary"><Link href="/dashboard/manage?bagian=meja">← Meja</Link><Print/><a className="cta secondary" href={"/api/table-qr/"+id} download>Unduh SVG</a></div><section className="panel receipt order-receipt-document order-qr-document"><div className="order-receipt-heading"><p className="order-receipt-kicker">Pemesanan meja</p><h2>{row.outlet}</h2><h1>{row.name}</h1></div><svg viewBox="0 0 65 65" role="img" aria-label="QR pemesanan meja" width="100%" shapeRendering="crispEdges"><rect width="65" height="65" fill="white"/><path d={path} fill="black"/></svg><h3>Pindai QR untuk pesan</h3><p>Pilih menu langsung dari ponsel Anda.</p><div className="order-receipt-end"><p>MUMIX ORDER</p></div></section></>;
}
