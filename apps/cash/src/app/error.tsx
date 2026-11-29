"use client";

export default function ErrorState({ reset }: { reset: () => void }) {
  return (
    <section className="error-panel">
      <h1>Halaman belum dapat dimuat</h1>
      <p role="alert">
        Permintaan terhenti. Muat ulang halaman untuk mencoba lagi.
      </p>
      <button type="button" onClick={reset}>
        Coba lagi
      </button>
    </section>
  );
}
