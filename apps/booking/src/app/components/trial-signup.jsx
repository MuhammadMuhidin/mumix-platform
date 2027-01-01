"use client";

import Link from "next/link";
import {useRef, useState} from "react";
import "./password-recovery.css";
import SecurePasswordField from "./secure-password-field";

/**
 * @param {{product:string, endpoint:string, loginPath:string, dashboardPath:string, nameLabel?:string, maxEmailLength?:number,
 * request?:(path:string, init:RequestInit)=>Promise<Response>}} props
 */
export default function TrialSignup({product, endpoint, loginPath, dashboardPath, nameLabel, maxEmailLength = 120, request = fetch}) {
  const [email, setEmail] = useState("");
  const [stage, setStage] = useState("email");
  const [proof, setProof] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const pending = useRef(false);

  async function send(body) {
    if (pending.current) return null;
    pending.current = true;
    setBusy(true);
    setError("");
    setStatus("");
    try {
      const response = await request(endpoint, {
        method: "POST",
        headers: {"Content-Type": "application/json"},
        cache: "no-store",
        body: JSON.stringify(body),
      });
      const result = await response.json();
      if (response.ok) return result;
      setError(result.error ?? "Permintaan belum dapat diproses. Coba lagi.");
    } catch {
      setError("Koneksi gagal. Coba lagi.");
    } finally {
      pending.current = false;
      setBusy(false);
    }
    return null;
  }

  async function requestCode(address) {
    const result = await send({action: "request", email: address});
    if (!result) return;
    setEmail(address);
    setProof("");
    setStage("code");
    setStatus(result.message);
  }

  async function submit(event) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    if (stage === "email") return requestCode(String(data.get("email")).trim());
    if (stage === "code") {
      const result = await send({action: "verify", email, code: data.get("code")});
      if (!result) return;
      if (typeof result.proof !== "string" || !/^[a-f0-9]{64}$/.test(result.proof)) {
        setError("Verifikasi belum dapat diproses. Coba lagi.");
        return;
      }
      setProof(result.proof);
      setStage("details");
      setStatus("Email berhasil diverifikasi. Lengkapi data sebelum kode kedaluwarsa.");
      return;
    }
    if (data.get("password") !== data.get("confirmation")) {
      setError("Konfirmasi kata sandi harus sama.");
      return;
    }
    const result = await send({action: "complete", email, proof, password: data.get("password"),
      ...(nameLabel ? {name: data.get("name")} : {})});
    if (result) window.location.assign(dashboardPath);
  }

  return (
    <div className="mumix-auth-wrap">
      <section className="mumix-auth-card" aria-labelledby="trial-signup-title">
        <div className="mumix-auth-heading">
          <p className="mumix-auth-eyebrow">{product}</p>
          <h1 id="trial-signup-title">Coba gratis 30 hari</h1>
          <p className="mumix-auth-description">{stage === "email"
            ? "Tanpa pembayaran di muka. Verifikasi email Anda untuk memulai."
            : stage === "code" ? `Masukkan kode 6 digit yang dikirim ke ${email}.`
              : `Email terverifikasi: ${email}.`}</p>
          <p className="mumix-auth-description">Uji coba untuk email baru berlaku 30 hari. Setelah berakhir, data tetap dapat dilihat dan perubahan dibatasi sampai langganan diperpanjang oleh admin.</p>
        </div>
        <form method="post" onSubmit={submit} aria-busy={busy}>
          {stage === "email" ? (
            <label key="email">Email<input name="email" type="email" autoComplete="email" autoCapitalize="none" maxLength={maxEmailLength} defaultValue={email} required disabled={busy}/></label>
          ) : stage === "code" ? (
            <label key="code">Kode verifikasi<input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required autoFocus disabled={busy}/></label>
          ) : (
            <fieldset key="details" className="mumix-recovery-fields" disabled={busy}>
              {nameLabel && <label>{nameLabel}<input name="name" autoComplete="organization" maxLength={100} required/></label>}
              <SecurePasswordField label="Kata sandi" minLength={15}/>
              <SecurePasswordField label="Ulangi kata sandi" name="confirmation" minLength={15}/>
              <p className="mumix-auth-description">Gunakan 15–128 karakter.</p>
            </fieldset>
          )}
          {status && <p role="status">{status}</p>}
          {error && <p role="alert">{error}</p>}
          <button type="submit" disabled={busy}>{busy ? "Memproses…" : stage === "email" ? "Kirim kode" : stage === "code" ? "Verifikasi kode" : "Buat akun"}</button>
          {stage !== "email" && (
            <>
              <button type="button" className="secondary" disabled={busy} onClick={() => requestCode(email)}>{stage === "code" ? "Kirim ulang kode" : "Minta kode baru"}</button>
              <button type="button" className="secondary" disabled={busy} onClick={() => { setStage("email"); setProof(""); setError(""); setStatus(""); }}>Ganti email</button>
            </>
          )}
        </form>
        <Link href={loginPath} className="mumix-auth-cancel">Sudah punya akun? Masuk</Link>
      </section>
    </div>
  );
}
