"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { submitJson, SubmitError } from "@/app/submit";
import { PortalContent } from "@/app/portal/content";
import {
  visibilityFields,
  type PublicPortal,
  type Visibility,
} from "@/modules/transparency/dto";

export function VisibilityForm({
  profileId,
  initial,
  settings,
}: {
  profileId: string;
  initial: PublicPortal;
  settings: { [K in keyof Visibility]: boolean | null } & {
    visibilityVersion: string;
  };
}) {
  const [preview, setPreview] = useState(initial);
  const [visibility, setVisibility] = useState<Visibility>(() => Object.fromEntries(
    visibilityFields.map(([key]) => [key, key === "allow_proofs" ? !!initial.proof : settings[key] ?? false]),
  ) as Visibility);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [expectedVisibility, setExpectedVisibility] = useState(settings.visibilityVersion);
  const [stale, setStale] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const previewButton = useRef<HTMLButtonElement>(null);
  const dialogTitle = useId();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || stale) return;
    setBusy(true);
    setError("");
    setSaved(false);
    const button = (event.nativeEvent as SubmitEvent).submitter;
    const save = button?.getAttribute("value") === "save";
    try {
      if (save) {
        const result: { visibilityVersion: string } = await submitJson("/api/customer/portal", {
          action: "VISIBILITY",
          profileId,
          expectedVisibility,
          visibility,
        });
        setExpectedVisibility(result.visibilityVersion);
        setSaved(true);
      } else {
        setPreview(await submitJson("/api/customer/portal/preview", visibility));
        dialog.current?.showModal();
      }
    } catch (problem) {
      if (problem instanceof SubmitError && problem.status === 409) setStale(true);
      setError(
        problem instanceof Error
          ? problem.message
          : "Pengaturan belum tersimpan.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section>
      <h2>Visibilitas publik</h2>
      <p>
        Siapa saja yang memiliki tautan dapat melihat data terpilih. Untuk
        riwayat transaksi, pilih setiap entri dari halaman Arus Kas. Aktifkan pengiriman bukti hanya jika anggota boleh mencari tagihan menggunakan kode anggota. Portal lama yang belum menyetujui pencarian tagihan perlu mengaktifkan pengaturan ini. Aktifkan detail anggota hanya setelah memperoleh persetujuan publikasi nama, status dan kuitansi.
      </p>
      <form method="post" action="/api/customer/portal" onSubmit={submit} aria-busy={busy} autoComplete="off">
        <fieldset disabled={busy || stale}>
          <legend>Data yang ditampilkan</legend>
          {visibilityFields.map(([key, label]) => (
            <label key={key}>
              <input
                name={key}
                type="checkbox"
                checked={!!visibility[key]}
                onChange={(event) => {
                  const checked = event.currentTarget.checked;
                  setVisibility((previous) => ({ ...previous, [key]: checked }));
                  setSaved(false);
                }}
              />
              {label}
            </label>
          ))}
        </fieldset>
        <div className="actions">
          <button ref={previewButton} className="secondary" disabled={busy || stale}>
            Pratinjau pengunjung
          </button>
          <button value="save" disabled={busy || stale}>
            {busy ? "Memproses…" : "Simpan visibilitas"}
          </button>
        </div>
        {saved && <output>Visibilitas tersimpan.</output>}
        {error && <span role="alert">{error}</span>}
        {stale && <button type="button" onClick={() => window.location.reload()}>Muat ulang pengaturan</button>}
      </form>
      <dialog
        ref={dialog}
        className="portal-preview"
        aria-labelledby={dialogTitle}
        onClose={() => previewButton.current?.focus({ preventScroll: true })}
      >
        <div className="row">
          <h2 id={dialogTitle}>Pratinjau pengunjung</h2>
          <button
            type="button"
            autoFocus
            className="secondary"
            onClick={() => dialog.current?.close()}
          >
            Tutup
          </button>
        </div>
        <PortalContent portal={preview} preview />
      </dialog>
    </section>
  );
}

export function ShareLink({ address }: { address: string }) {
  const [message, setMessage] = useState("");
  return (
    <div className="share-link">
      <label>
        Alamat publik
        <input
          readOnly
          value={address}
          onFocus={(event) => event.currentTarget.select()}
        />
      </label>
      <button
        type="button"
        className="secondary"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(address);
            setMessage("Tautan disalin.");
          } catch {
            setMessage("Salin alamat dari kolom di atas.");
          }
        }}
      >
        Salin tautan
      </button>
      <span role="status">{message}</span>
    </div>
  );
}
