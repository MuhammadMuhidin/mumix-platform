import { z } from "zod";
import { endpoint } from "@/shared/http";
import { clientAddress, limit } from "@/shared/rate-limit";
import { missing } from "@/shared/errors";
import { memberInvoices } from "@/modules/transparency/members";
import { reportResponse } from "@/modules/report/export";

export const GET = endpoint(async ({ req }) => {
  await limit("public","member-receipt",clientAddress(req.headers),20,60);
  const invoice = z.uuid().parse(req.nextUrl.searchParams.get("invoice"));
  const slug = req.nextUrl.pathname.split("/").at(-2) ?? "";
  const { rows } = await memberInvoices(slug,{month:"",q:"",overdue:false,page:1},invoice);
  const row=rows[0];
  if (!row || row.status!=="PAID" || !row.received_on) throw missing();
  const response = await reportResponse({
    title:"Kuitansi pembayaran iuran",from:row.received_on,to:row.received_on,asOf:row.asOf.toISOString(),
    timezone:row.timezone,privacy:"Publik · "+slug,sections:[{heading:"Pembayaran tercatat",columns:["Uraian","Detail pembayaran"],
      rows:[["Referensi",row.id],["Anggota",row.member_name+" · "+row.member_code],["Iuran",row.contribution],["Periode",row.period],["Diterima",row.received_on],["Nominal (IDR)",{rupiah:row.amount}]]}],
  },"pdf");
  response.headers.set("Content-Disposition",'attachment; filename="kuitansi-'+row.id+'.pdf"');
  return response;
});
