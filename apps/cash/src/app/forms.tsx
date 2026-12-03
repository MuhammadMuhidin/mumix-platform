"use client";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { formatMoney } from "@/modules/finance/input";
import { useRouter } from "next/navigation";
import { PortalAvailability } from "./dashboard/availability";
import { submitJson, SubmitError } from "./submit";
import SecurePasswordField from "./components/secure-password-field";
import IssuedCredential from "./components/issued-credential";
import { useFinanceScope, reserveAttempt, clearAttempt } from "./finance-attempt";
export type Field = {
  name: string;
  label: string;
  type?:
    | "text"
    | "textarea"
    | "password"
    | "email"
    | "number"
    | "boolean"
    | "date"
    | "month"
    | "checkboxes";
  value?: string;
  options?: { value: string; label: string; amount?: string }[];
  autoComplete?: string;
  minLength?: number;
  maxLength?: number;
  optional?: boolean;
  readOnly?: boolean;
};
type Props = {
  path: string;
  label: string;
  fields?: Field[];
  fixed?: Record<string, string | boolean>;
  confirmText?: string;
  inlineConfirmation?: boolean;
  login?: boolean;
  logout?: boolean;
  idempotent?: boolean;
  successMessage?: string;
  danger?: boolean;
  resetOnSuccess?: boolean;
};
export function ActionForm({
  path,
  label,
  fields = [],
  fixed = {},
  confirmText,
  inlineConfirmation = false,
  login,
  logout,
  idempotent,
  successMessage,
  danger,
  resetOnSuccess,
}: Props) {
  const submitting = useRef(false);
  const financeScope = useFinanceScope();
  const [reauth, setReauth] = useState(false);
  const router = useRouter();
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [result, setResult] = useState(""),
    [issued, setIssued] = useState(""),
    [preview, setPreview] = useState(
      fields.find((f) => f.name === "slug")?.value ?? "",
    );
  const [confirmation, setConfirmation] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const answer = useRef<((value: boolean) => void) | null>(null);
  const dialogTitle = useId();
  useEffect(() => {
    if (!result) return;
    const timeout = setTimeout(() => setResult(""), 5000);
    const clear = () => setResult("");
    window.addEventListener("cash:toast", clear);
    return () => {
      clearTimeout(timeout);
      window.removeEventListener("cash:toast", clear);
    };
  }, [result]);
  function confirmAction(message: string) {
    setConfirmation(message);
    return new Promise<boolean>((resolve) => {
      answer.current = resolve;
      if (!inlineConfirmation) {
        if (!dialog.current) { answer.current = null; resolve(false); return; }
        dialog.current.showModal();
      }
    });
  }
  function completeConfirmation() {
    answer.current?.(dialog.current?.returnValue === "confirm");
    answer.current = null;
  }
  function completeInline(value: boolean) {
    const resolve = answer.current;
    answer.current = null;
    setConfirmation("");
    resolve?.(value);
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    if (submitting.current || answer.current || issued) return;
    submitting.current = true;
    try {
      const data = new FormData(form);
      let confirmation = confirmText;
      if ((fixed.action === "PAY" || fixed.action === "BULK_PAY")) {
        const selected = fields
          .find((f) => f.name === "invoiceIds")!
          .options!.filter((o) => data.getAll("invoiceIds").includes(o.value));
        if (!selected.length) {
          setError("Pilih setidaknya satu tagihan.");
          return;
        }
        confirmation = [
          confirmText,
          ...selected.map((o) => o.label),
          "Jumlah diterima " +
            formatMoney(
              selected.reduce((sum, o) => sum + BigInt(o.amount!), 0n).toString(),
            ),
          data.get("date"),
        ].join("\n");
      } else if (
        ["REVERSE", "REVERSE_PAYMENT", "APPROVE_PROOF", "REJECT_PROOF"].includes(
          String(fixed.action),
        )
      ) {
        confirmation = [confirmText, data.get("date"), data.get("note")]
          .filter(Boolean)
          .join("\n");
      }
      if (confirmation) {
        if (dialog.current) dialog.current.returnValue = "";
        if (!(await confirmAction(confirmation))) return;
      }
      setBusy(true);
      setReauth(false);
      setError("");
      setResult("");
      try {
        const payload: Record<string, string | string[] | boolean | number> = {
          ...fixed,
        };
        for (const f of fields) {
          const value = String(data.get(f.name) ?? "");
          payload[f.name] =
            f.type === "checkboxes"
              ? data.getAll(f.name).map(String)
              : f.type === "number"
                ? Number(value)
                : f.type === "boolean"
                  ? value === "true"
                  : value;
        }
        const attempt = idempotent ? await reserveAttempt(financeScope, path, payload) : null;
        if (attempt) payload.key = attempt.key;
        const body = await submitJson(path, payload, attempt && financeScope ? { "X-Cash-Finance-Scope": financeScope } : undefined);
        if (login || logout) {
          window.location.assign(
            logout ? (body.redirectTo || "/login") : body.mustChangePassword ? "/dashboard/change-password" : body.role === "ADMIN" ? "/admin" : "/dashboard",
          );
          return;
        }
        if (idempotent) {
          if (attempt) clearAttempt(attempt);
          form.reset();
        }
        if (resetOnSuccess) form.reset();
        window.dispatchEvent(new Event("cash:toast"));
        const newCredential = typeof body.credential === "string" && /^[0-9a-f]{64}$/.test(body.credential) ? body.credential : "";
        if (newCredential) setIssued(newCredential);
        else if (path === "/api/admin/accounts" && fixed.action === "RESET") {
          setError("Reset diproses, tetapi kata sandi sementara tidak diterima. Jangan ulangi sebelum memeriksa akun.");
          return;
        }
        setResult(
          Array.isArray(body.paymentIds)
                ? body.paymentIds.length + " pembayaran anggota dicatat."
              : typeof body.generated === "number"
                ? body.generated + " tagihan baru dibuat."
                : (successMessage ?? "Perubahan tersimpan."),
        );
        if (!newCredential) router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Permintaan gagal.");
        if (err instanceof SubmitError && err.status === 401 && !login && !logout) setReauth(true);
      } finally {
        setBusy(false);
      }
    } finally {
      submitting.current = false;
    }
  }
  return (
    <>
      <form method="post" action={path} onSubmit={submit} aria-busy={busy}>
        {fields.map((f) =>
          f.type === "checkboxes" ? (
            <fieldset key={f.name}>
              <legend>{f.label}</legend>
              {f.options?.map((o) => (
                <label key={o.value}>
                  <input type="checkbox" name={f.name} value={o.value} />{" "}
                  {o.label}
                </label>
              ))}
            </fieldset>
          ) : f.type === "password" ? (
            <SecurePasswordField key={f.name} name={f.name} label={f.label} autoComplete={f.autoComplete??"new-password"} minLength={f.minLength} maxLength={f.maxLength??256} required={!f.optional} defaultValue={f.value??""}/>
          ) : (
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
              ) : f.type === "textarea" ? (
                <textarea
                  name={f.name}
                  rows={3}
                  required={!f.optional}
                  maxLength={f.maxLength}
                  minLength={f.minLength}
                  defaultValue={f.value}
                  readOnly={f.readOnly}
                />
              ) : (
                <input
                  name={f.name}
                  type={f.type ?? "text"}
                  required={!f.optional}
                  maxLength={f.maxLength}
                  defaultValue={f.value}
                  readOnly={f.readOnly}
                  minLength={f.minLength}
                  autoComplete={f.autoComplete ?? "off"}
                  aria-describedby={
                    f.name === "slug" && !f.readOnly ? "slug-hint" : undefined
                  }
                  onChange={
                    f.name === "slug"
                      ? (e) => setPreview(e.target.value)
                      : undefined
                  }
                />
              )}
            </label>
          ),
        )}
        {fields.some((f) => f.name === "slug" && !f.readOnly) && (
          <PortalAvailability slug={preview} />
        )}
        <button className={danger ? "cash-admin-danger" : undefined} disabled={busy||!!issued||(inlineConfirmation&&!!confirmation)}>{busy ? "Memproses…" : label}</button>
        {error && <span role="alert">{error}</span>}
        {reauth && <p><a href="/login" target="_blank" rel="noopener noreferrer">Masuk kembali di tab baru</a>. Setelah berhasil, kembali ke form ini dan kirim ulang tanpa mengubah isian.</p>}
        {result && (
          <output role="status" className="toast">
            {result}
          </output>
        )}
      </form>
      {issued&&<IssuedCredential credential={issued} onDismiss={()=>{setIssued("");router.refresh();}}/>}
      {inlineConfirmation && confirmation && (
        <section className="cash-inline-confirmation" aria-labelledby={dialogTitle}>
          <h3 id={dialogTitle}>Konfirmasi {label.toLowerCase()}</h3>
          <p className="dialog-copy">{confirmation}</p>
          <div className="cash-inline-confirmation-actions">
            <button type="button" className="secondary" autoFocus onClick={()=>completeInline(false)}>Batal</button>
            <button type="button" onClick={()=>completeInline(true)}>Konfirmasi</button>
          </div>
        </section>
      )}
      {!inlineConfirmation && (confirmation || confirmText || (fixed.action === "PAY" || fixed.action === "BULK_PAY")) && (
        <dialog
          ref={dialog}
          aria-labelledby={dialogTitle}
          onClose={completeConfirmation}
        >
          <h2 id={dialogTitle}>Konfirmasi {label.toLowerCase()}</h2>
          <p className="dialog-copy">{confirmation}</p>
          <div className="actions">
            <button
              className="secondary"
              type="button"
              autoFocus
              onClick={() => dialog.current?.close("cancel")}
            >
              Batal
            </button>
            <button
              type="button"
              onClick={() => dialog.current?.close("confirm")}
            >
              Konfirmasi
            </button>
          </div>
        </dialog>
      )}
    </>
  );
}
