"use client";
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { submitWithCsrf, SubmitError } from "@/app/submit";
// Preserve the original when compression is unavailable or would enlarge it.
export async function compressProof(file: File): Promise<File> {
  if (file.size <= 1024 * 1024 || !["image/jpeg", "image/png"].includes(file.type)) return file;
  // Bound decode input; the server still enforces type, dimensions, scan and byte limits.
  if (file.size > 20 * 1024 * 1024) return file;
  try {
    const image = await createImageBitmap(file);
    try {
      const scale = Math.min(1, 1920 / Math.max(image.width, image.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      const context = canvas.getContext("2d");
      if (!context) return file;
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, file.type, 0.85));
      return blob && blob.type === file.type && blob.size < file.size
        ? new File([blob], file.name, { type: blob.type, lastModified: file.lastModified })
        : file;
    } finally {
      image.close();
    }
  } catch {
    return file;
  }
}

export function Upload(props: { entryId: string } | { slug: string }) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const [reauth, setReauth] = useState(false);
  const [filename, setFilename] = useState("");
  const visitor = "slug" in props;
  const router = useRouter();
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const selected = data.get("file");
    if (busy || !(selected instanceof File)) return;
    setBusy(true);
    setSent(false);
    setReauth(false);
    setError("");
    try {
      const file = visitor ? await compressProof(selected) : selected;
      if (file.size > 5242880) throw Error("Ukuran gambar melebihi 5 MiB.");
      const response = await submitWithCsrf(
        visitor
          ? "/api/public/" + props.slug + "/proofs"
          : "/api/customer/receipts?entryId=" + props.entryId,
        {
          method: "POST",
          headers: {
            "Content-Type": file.type,
            ...(visitor ? { "X-Proof-Token": String(data.get("secret")) } : data.has("replacePending") ? { "X-Replace-Pending": "yes" } : {}),
          },
          body: file,
        },
      );
      if (!response.ok) throw new SubmitError(response.status, (await response.json()).error);
      if (visitor) {
        form.reset();
        setFilename("");
        setSent(true);
      } else router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unggahan gagal.");
      if (!visitor && e instanceof SubmitError && e.status === 401) setReauth(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form method="post" encType="multipart/form-data" onSubmit={submit} aria-busy={busy}>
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
      {!visitor && <label><input type="checkbox" name="replacePending" /> Ganti percobaan lampiran yang belum selesai (lampiran yang sudah tersimpan tidak dapat diganti).</label>}
      <button disabled={busy}>
        {busy ? "Memeriksa bukti…" : "Lampirkan bukti"}
      </button>
      {sent && (
        <output>Bukti diterima dan menunggu verifikasi bendahara.</output>
      )}
      {error && <span role="alert">{error}</span>}
      {reauth && <p><a href="/login" target="_blank" rel="noopener noreferrer">Masuk kembali di tab baru</a>, lalu ulangi unggahan.</p>}
    </form>
  );
}
