import Link from "next/link";
import {Icon} from "./components/icons";
export default function NotFound(){return <div className="auth-wrap"><section className="panel auth-card"><span className="icon-tile"><Icon name="qr" size={24}/></span><h1>Halaman tidak tersedia</h1><p className="muted">Periksa kembali tautan Anda. Jika memesan dari meja, pindai QR yang tersedia atau hubungi kasir.</p><Link className="cta" href="/">Kembali ke beranda</Link></section></div>;}
