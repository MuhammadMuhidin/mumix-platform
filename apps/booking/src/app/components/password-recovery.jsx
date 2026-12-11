"use client";

import Link from "next/link";
import {useCallback, useRef, useState} from "react";
import "./password-recovery.css";
import SecurePasswordField from "./secure-password-field";

const genericConfirmation = "Jika email tersebut memenuhi syarat, tautan reset kata sandi akan dikirim.";
const linkProblems = {
  invalid: "Tautan tidak valid atau sudah digunakan.",
  expired: "Tautan sudah kedaluwarsa.",
  conflict: "Email baru sudah digunakan. Hubungi admin.",
  unavailable: "Tautan belum dapat dibuka dengan aman. Buka kembali email menggunakan browser utama.",
};

/**
 * @param {{mode:"forgot"|"change"|"confirm-email", endpoint:string, loginPath:string, forgotPath:string,
 * product?:string, maxEmailLength?:number, wedding?:boolean,
 * request?:(path:string, init:RequestInit)=>Promise<Response>}} props
 */
export default function PasswordRecovery({
  mode, endpoint, loginPath, forgotPath, product, maxEmailLength = 254,
  wedding = false, request = fetch,
}) {
  const forgot = mode === "forgot";
  const confirmEmail = mode === "confirm-email";
  const [link, setLink] = useState(null);
  const [problem, setProblem] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [complete, setComplete] = useState(false);
  const pending = useRef(false);
  const captured = useRef(false);
  const captureLink = useCallback((node) => {
    if (!node || forgot || captured.current) return;
    captured.current = true;
    const {hash, pathname, search} = window.location;
    const token = hash.slice(1);
    const setup = new URLSearchParams(search).get("tujuan") === "setup";
    // Publish the captured link before touching the router's patched History API.
    // A browser/history failure must not leave the recovery screen loading forever.
    setLink({token, setup});
    try {
      if (hash) window.history.replaceState(window.history.state, "", pathname + search);
      if (!/^[a-f0-9]{64}$/.test(token)) setProblem("invalid");
    } catch {
      setProblem("unavailable");
    }
  }, [forgot]);
  const title = confirmEmail ? "Konfirmasi email baru" : forgot ? "Lupa kata sandi" : link?.setup ? "Atur kata sandi" : "Reset kata sandi";

  async function submit(event) {
    event.preventDefault();
    if (pending.current || complete) return;
    const data = new FormData(event.currentTarget);
    const password = data.get("password");
    const confirmation = data.get("confirmation");
    setError("");
    if (!forgot && !confirmEmail && password !== confirmation) {
      setError("Konfirmasi kata sandi harus sama.");
      return;
    }
    pending.current = true;
    setBusy(true);
    try {
      const response = await request(endpoint, {
        method: "POST",
        headers: {"Content-Type": "application/json"},
        cache: "no-store",
        referrerPolicy: "no-referrer",
        body: JSON.stringify(forgot ? {email: data.get("email")} : confirmEmail ? {token: link?.token, operation: "confirm-email"} : {token: link?.token, password, confirmation}),
      });
      if (forgot && response.ok) {
        setComplete(true);
        return;
      }
      const result = await response.json();
      if (!forgot && response.ok && (result.status === "changed" || (confirmEmail && result.status === "setup_required"))) {
        setComplete(true);
        window.location.replace(loginPath + (confirmEmail ? (result.status === "setup_required" ? "?email=setup" : "?email=changed") : link?.setup ? "?password=setup" : "?password=changed"));
      } else if (!forgot && Object.hasOwn(linkProblems, result.status)) {
        setProblem(result.status);
      } else if (!forgot && result.status === "rate_limited") {
        setError("Terlalu banyak percobaan. Coba lagi nanti.");
      } else if (!forgot && result.status === "invalid_password") {
        setError("Gunakan kata sandi baru yang berbeda dari kata sandi lama dan email akun.");
      } else {
        setError("Permintaan belum dapat diproses. Coba lagi.");
      }
    } catch {
      setError("Koneksi gagal. Coba lagi.");
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return (
    <div className={wedding ? "mumix-auth-wrap mumix-wedding-auth" : "mumix-auth-wrap"} ref={captureLink}>
      <section className="mumix-auth-card" aria-labelledby="password-recovery-title">
        <div className="mumix-auth-heading">
          {product && <p className="mumix-auth-eyebrow">{product}</p>}
          <h1 id="password-recovery-title">{complete && forgot ? "Permintaan diproses" : title}</h1>
        </div>
        {complete ? (
          <p role="status">{forgot ? genericConfirmation : confirmEmail ? "Email berhasil dikonfirmasi." : "Kata sandi tersimpan. Mengarahkan ke halaman masuk…"}</p>
        ) : problem ? (
          <>
            <p role="alert">{linkProblems[problem]}</p>
            {confirmEmail ? <p>Hubungi admin untuk meminta tautan konfirmasi baru.</p> : link?.setup
              ? <p>Hubungi admin untuk meminta tautan pengaturan baru.</p>
              : <Link href={forgotPath}>Minta tautan baru</Link>}
          </>
        ) : forgot || link ? (
          <form method="post" onSubmit={submit} aria-busy={busy}>
            {forgot ? (
              <label>Email<input name="email" type="email" autoComplete="email" autoCapitalize="none" maxLength={maxEmailLength} required disabled={busy}/></label>
            ) : confirmEmail ? <p>Konfirmasikan email baru untuk akun Anda.</p> : (
              <fieldset className="mumix-recovery-fields" disabled={busy}>
                <p className="mumix-auth-description">Gunakan 15–128 karakter untuk kata sandi baru.</p>
                <SecurePasswordField label="Kata sandi baru" minLength={15}/>
                <SecurePasswordField label="Ulangi kata sandi" name="confirmation" minLength={15}/>
              </fieldset>
            )}
            {error && <p role="alert">{error}</p>}
            <button type="submit" disabled={busy}>{busy ? "Memproses…" : forgot ? "Kirim tautan reset" : confirmEmail ? "Konfirmasi email" : "Simpan kata sandi"}</button>
          </form>
        ) : <>
          <p role="status">Memuat…</p>
          <p className="mumix-auth-description">Jika halaman tidak terbuka, buka kembali tautan dari email menggunakan browser utama.</p>
          <noscript><p role="alert">JavaScript diperlukan untuk membuka tautan pengaturan kata sandi.</p></noscript>
        </>}
        <Link href={loginPath} className="mumix-auth-cancel">Kembali ke halaman masuk</Link>
      </section>
    </div>
  );
}
