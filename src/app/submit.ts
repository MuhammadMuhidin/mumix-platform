export async function submitJson(path: string, payload: unknown) {
  const csrf = await fetch("/api/auth/csrf", { cache: "no-store" }).then((r) =>
    r.json(),
  );
  const response = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf.token },
    body: JSON.stringify(payload),
  });
  const data = await response.json();
  if (!response.ok)
    throw new Error(data.error ?? "Perubahan belum tersimpan. Coba lagi.");
  return data;
}
