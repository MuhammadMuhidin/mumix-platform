"use client";
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
export function Upload(props: { entryId: string } | { slug: string }) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const [filename, setFilename] = useState("");
  const visitor = "slug" in props;
  const router = useRouter();
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const file = data.get("file");
    if (busy || !(file instanceof File)) return;
    setBusy(true);
    setSent(false);
    setError("");
    try {
      if (file.size > 5242880) throw Error("Ukuran gambar melebihi 5 MiB.");
      const csrf = await (
        await fetch("/api/auth/csrf", { cache: "no-store" })
      ).json();
      const response = await fetch(
        visitor
          ? "/api/public/" + props.slug + "/proofs"
          : "/api/customer/receipts?entryId=" + props.entryId,
        {
          method: "POST",
          headers: {
            "Content-Type": file.type,
            "X-CSRF-Token": csrf.token,
            ...(visitor ? { "X-Proof-Token": String(data.get("secret")) } : {}),
          },
          body: file,
        },
      );
      if (!response.ok) throw Error((await response.json()).error);
      if (visitor) {
        form.reset();
        setFilename("");
        setSent(true);
      } else router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unggahan gagal.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} aria-busy={busy}>
      {visitor && (
        <label>
          Kode unggah dari bendahara
          <input
            type="password"
            name="secret"
            required
            maxLength={64}
            autoComplete="off"
          />
        </label>
      )}
      <label>
        Bukti transaksi (JPEG/PNG, maks. 5 MiB)
        <span className="file-picker">
          <span aria-hidden="true">
            <strong>Pilih berkas</strong> {filename || "Belum ada berkas"}
          </span>
          <input
            type="file"
            name="file"
            accept="image/png,image/jpeg"
            required
            onChange={(event) =>
              setFilename(event.currentTarget.files?.[0]?.name ?? "")
            }
          />
        </span>
      </label>
      <button disabled={busy}>
        {busy ? "Memeriksa bukti…" : "Lampirkan bukti"}
      </button>
      {sent && (
        <output>Bukti diterima dan menunggu verifikasi bendahara.</output>
      )}
      {error && <span role="alert">{error}</span>}
    </form>
  );
}
