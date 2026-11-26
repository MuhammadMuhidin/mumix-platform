import Link from "next/link";
import { publicPlans } from "@/modules/transparency/service";
import { config } from "@/shared/config";
export default async function Home() {
  const plans = await publicPlans();
  const wa = config().WHATSAPP_NUMBER;
  return (
    <>
      <section className="hero">
        <h1>Satu portal untuk kas bersama.</h1>
        <p className="lead">
          Kelola akses bendahara dan bagikan identitas kas melalui portal
          transparansi pilihan Anda.
        </p>
        <Link className="button" href="/login">
          Masuk ke akun
        </Link>
      </section>
      <h2>Paket langganan</h2>
      {plans.length ? (
        <div className="grid">
          {plans.map((p) => (
            <article key={p.name}>
              <h2>{p.name}</h2>
              <p>
                {new Intl.NumberFormat("id-ID", {
                  style: "currency",
                  currency: "IDR",
                  maximumFractionDigits: 0,
                }).format(BigInt(p.price))}{" "}
                · {p.days} hari
              </p>
              {wa && (
                <a
                  href={`https://wa.me/${wa}?text=${encodeURIComponent("Saya ingin memesan paket " + p.name)}`}
                >
                  Pesan melalui WhatsApp
                </a>
              )}
            </article>
          ))}
        </div>
      ) : (
        <p>Belum ada paket yang tersedia.</p>
      )}
      <section>
        <h2>Bagaimana cara mendapatkan akun?</h2>
        <p>
          Hubungi admin MUMIX untuk memilih paket. Setelah pembayaran
          diverifikasi, admin memberikan kode sekali pakai untuk membuat kata
          sandi.
        </p>
      </section>
    </>
  );
}
