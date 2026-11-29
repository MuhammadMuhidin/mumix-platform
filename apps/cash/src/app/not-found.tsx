import Link from "next/link";
export default function Missing() {
  return (
    <section className="error-panel">
      <h1>Halaman tidak tersedia</h1>
      <Link href="/">Ke beranda</Link>
    </section>
  );
}
