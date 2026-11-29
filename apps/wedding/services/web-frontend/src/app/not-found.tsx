import Link from 'next/link';

export default function NotFound() {
  return <main className="shell narrow"><h1>Halaman tidak ditemukan</h1><Link href="/">Kembali ke katalog</Link></main>;
}
