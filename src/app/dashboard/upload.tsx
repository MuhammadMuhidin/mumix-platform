"use client";
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
export function Upload({ entryId }: { entryId: string }) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const router = useRouter();
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const file = new FormData(event.currentTarget).get("file");
    if (busy || !(file instanceof File)) return;
    setBusy(true);
    setError("");
    try {
      if (file.size > 5242880) throw Error("Ukuran gambar melebihi 5 MiB.");
      const csrf = await (
        await fetch("/api/auth/csrf", { cache: "no-store" })
      ).json();
      const response = await fetch(
        "/api/customer/receipts?entryId=" + entryId,
        {
          method: "POST",
          headers: { "Content-Type": file.type, "X-CSRF-Token": csrf.token },
          body: file,
        },
      );
      if (!response.ok) throw Error((await response.json()).error);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unggahan gagal.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit}>
      <label>
        Bukti transaksi (JPEG/PNG, maks. 5 MiB)
        <input type="file" name="file" accept="image/png,image/jpeg" required />
      </label>
      <button disabled={busy}>
        {busy ? "Memeriksa bukti…" : "Lampirkan bukti"}
      </button>
      {error && <span role="alert">{error}</span>}
    </form>
  );
}
