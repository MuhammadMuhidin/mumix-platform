export class SubmitError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export async function submitWithCsrf(path: string, init: RequestInit) {
  // Retry only an explicit CSRF mismatch, before the handler has executed.
  for (let attempt = 0; attempt < 2; attempt++) {
    const csrfResponse = await fetch("/api/auth/csrf", { cache: "no-store" });
    if (!csrfResponse.ok) throw new SubmitError(csrfResponse.status, "Verifikasi keamanan belum tersedia.");
    const { token } = await csrfResponse.json();
    const headers = new Headers(init.headers);
    headers.set("X-CSRF-Token", token);
    const response = await fetch(path, { ...init, method: "POST", headers });
    if (attempt === 0 && response.status === 403 && response.headers.get("X-Cash-CSRF") === "retry") continue;
    return response;
  }
  throw new SubmitError(403, "Verifikasi keamanan gagal. Coba kembali.");
}

export async function submitJson(path: string, payload: unknown, extraHeaders?: Record<string, string>) {
  const response = await submitWithCsrf(path, {
    headers: { "Content-Type": "application/json", ...extraHeaders },
    body: JSON.stringify(payload),
  });
  const data = await response.json();
  if (!response.ok)
    throw new SubmitError(response.status, data.error ?? "Perubahan belum tersimpan. Coba lagi.");
  return data;
}
