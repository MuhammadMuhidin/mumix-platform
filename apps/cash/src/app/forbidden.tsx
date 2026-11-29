import Link from "next/link";
export default function Forbidden() {
  return (
    <section className="error-panel">
      <h1>Akses ditolak</h1>
      <Link href="/login">Kembali ke halaman masuk</Link>
    </section>
  );
}
