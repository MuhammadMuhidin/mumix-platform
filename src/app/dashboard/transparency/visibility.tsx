"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { submitJson } from "@/app/submit";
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
  settings: { [K in keyof Visibility]: boolean | null };
}) {
  const [preview, setPreview] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const previewButton = useRef<HTMLButtonElement>(null);
  const dialogTitle = useId();
  const router = useRouter();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    setSaved(false);
    const form = new FormData(event.currentTarget);
    const visibility = Object.fromEntries(
      visibilityFields.map(([key]) => [key, form.has(key)]),
    ) as Visibility;
    const button = (event.nativeEvent as SubmitEvent).submitter;
    const save = button?.getAttribute("value") === "save";
    try {
      const result: PublicPortal = await submitJson(
        "/api/customer/portal/preview",
        visibility,
      );
      if (save) {
        await submitJson("/api/customer/portal", {
          action: "VISIBILITY",
          profileId,
          visibility,
        });
        setSaved(true);
        router.refresh();
      } else {
        setPreview(result);
        dialog.current?.showModal();
      }
    } catch (problem) {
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
        riwayat transaksi, pilih setiap entri dari halaman Cashflow.
      </p>
      <form method="post" action="/api/customer/portal" onSubmit={submit} aria-busy={busy}>
        <fieldset>
          <legend>Data yang ditampilkan</legend>
          {visibilityFields.map(([key, label]) => (
            <label key={key}>
              <input
                name={key}
                type="checkbox"
                defaultChecked={settings[key] ?? !!initial.proof}
              />
              {label}
            </label>
          ))}
        </fieldset>
        <div className="actions">
          <button ref={previewButton} className="secondary" disabled={busy}>
            Pratinjau pengunjung
          </button>
          <button value="save" disabled={busy}>
            {busy ? "Memproses…" : "Simpan visibilitas"}
          </button>
        </div>
        {saved && <output>Visibilitas tersimpan.</output>}
        {error && <span role="alert">{error}</span>}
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
