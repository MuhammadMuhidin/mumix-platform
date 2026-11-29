'use client';

export default function ErrorPage({ reset }: { reset: () => void }) {
  return <main className="shell narrow"><h1>Halaman belum tersedia</h1>
    <p>Terjadi kendala saat memuat data.</p><button type="button" onClick={reset}>Coba lagi</button></main>;
}
