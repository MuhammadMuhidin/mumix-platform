import Link from "next/link";
export const dynamic="force-dynamic";
export default function Home(){
 const number=process.env.WHATSAPP_NUMBER;
 const contact=number&&/^\d{8,15}$/.test(number)?`https://wa.me/${number}`:null;
 return <section className="hero"><p className="muted">MUMIX ORDER</p><h1>Scan. Pesan. Bayar.</h1><p>Pemesanan melalui QR meja dan pembayaran langsung di kasir. Mumix Order sedang dalam tahap pengembangan.</p>{contact?<a className="cta" href={contact}>Hubungi MUMIX</a>:null}<p><Link href="/login">Masuk ke akun</Link></p></section>;
}
