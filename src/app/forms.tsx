"use client";
import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
type Field = {
  name: string;
  label: string;
  type?: "text" | "password" | "email" | "number" | "boolean";
  value?: string;
  options?: { value: string; label: string }[];
  autoComplete?: string;
  minLength?: number;
  readOnly?: boolean;
};
type Props = {
  path: string;
  label: string;
  fields?: Field[];
  fixed?: Record<string, string>;
  confirmText?: string;
  login?: boolean;
  logout?: boolean;
};
export function ActionForm({
  path,
  label,
  fields = [],
  fixed = {},
  confirmText,
  login,
  logout,
}: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [result, setResult] = useState(""),
    [preview, setPreview] = useState("");
  const [availability, setAvailability] = useState("");
  useEffect(() => {
    if (!preview) return;
    const ctrl = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(
          "/api/customer/availability?slug=" + encodeURIComponent(preview),
          { signal: ctrl.signal, cache: "no-store" },
        );
        const data = await res.json();
        if (!ctrl.signal.aborted)
          setAvailability(
            res.ok && data.available
              ? "Tersedia saat diperiksa."
              : "Slug tidak tersedia.",
          );
      } catch {
        if (!ctrl.signal.aborted)
          setAvailability("Pemeriksaan belum berhasil.");
      }
    }, 350);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [preview]);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    if (busy || (confirmText && !window.confirm(confirmText))) return;
    setBusy(true);
    setError("");
    setResult("");
    try {
      const data = new FormData(form);
      const payload: Record<string, string | boolean | number> = { ...fixed };
      for (const f of fields) {
        const value = String(data.get(f.name) ?? "");
        payload[f.name] =
          f.type === "number"
            ? Number(value)
            : f.type === "boolean"
              ? value === "true"
              : value;
      }
      const csrf = await fetch("/api/auth/csrf", { cache: "no-store" }).then(
        (r) => r.json(),
      );
      const res = await fetch(path, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-CSRF-Token": csrf.token,
        },
        body: JSON.stringify(payload),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "Gagal menyimpan perubahan.");
      if (login || logout) {
        window.location.assign(
          logout ? "/login" : body.role === "ADMIN" ? "/admin" : "/dashboard",
        );
        return;
      }
      setResult(
        body.credential
          ? "Kode sekali pakai (30 menit). Serahkan secara privat: " +
              body.credential
          : "Perubahan tersimpan.",
      );
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Permintaan gagal.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit}>
      {fields.map((f) => (
        <label key={f.name}>
          {f.label}
          {f.options ? (
            <select name={f.name} required defaultValue={f.value}>
              {f.options.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          ) : (
            <input
              name={f.name}
              type={f.type ?? "text"}
              required
              defaultValue={f.value}
              readOnly={f.readOnly}
              minLength={f.minLength}
              autoComplete={f.autoComplete ?? "off"}
              onChange={
                f.name === "slug"
                  ? (e) => {
                      setAvailability("");
                      setPreview(e.target.value);
                    }
                  : undefined
              }
            />
          )}
        </label>
      ))}
      {preview && (
        <small>
          Alamat portal <code>/member/{preview}</code>{" "}
          <span role="status">{availability}</span>
        </small>
      )}
      <button disabled={busy}>{busy ? "Memproses…" : label}</button>
      {error && <span role="alert">{error}</span>}
      {result && <output>{result}</output>}
    </form>
  );
}
