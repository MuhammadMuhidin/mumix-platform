import Link from "next/link";
import {notFound} from "next/navigation";
import {protectedPage} from "@/shared/page-auth";
import {memberFinancialDetail} from "@/modules/finance/customer-experience";
import {formatMoney} from "@/modules/finance/input";
import {CashWorkspace} from "../../workspace";
export default async function MemberDetail({params}:PageProps<"/dashboard/members/[id]">){
 const {id}=await params;if(!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id))notFound();
 const d=await protectedPage("customer", token=>memberFinancialDetail(token,id));if(!d)notFound();
 return <CashWorkspace current="members"><Link href="/dashboard/members">← Kembali ke anggota</Link><div className="page-heading"><h1>{d.member.name}</h1><p>Kode anggota · {d.member.code}</p></div><div className="cash-customer-balance"><p>Total tunggakan</p><strong>{formatMoney(d.total.arrears)}</strong></div><section><h2>Masa keanggotaan</h2>{d.membership.map(m=><p key={m.id}>{m.start} – {m.end??"Belum berakhir"}</p>)}</section><section><h2>Tagihan terbaru (maks. 25)</h2>{d.invoices.length?d.invoices.map(i=><div className="cash-customer-recent" key={i.id}><div><b>{i.label}</b><small>{i.day} · {i.status}</small></div><strong>{formatMoney(i.amount)}</strong></div>):<p>Belum ada tagihan.</p>}</section><section><h2>Riwayat pembayaran (maks. 25)</h2>{d.payments.length?d.payments.map(p=><div className="cash-customer-recent" key={p.id}><div><b>{p.method==="CASH"?"Tunai":"Transfer"}</b><small>{p.day}{p.reversed?" · Sudah dibalik":""}</small></div><strong>{formatMoney(p.amount)}</strong></div>):<p>Belum ada pembayaran.</p>}</section></CashWorkspace>
}
