"use client";

import { useEffect, useState } from "react";

export function PortalAvailability({ slug }: { slug: string }) {
  const [result, setResult] = useState<{ slug: string; message: string }>();
  useEffect(() => {
    if (
      !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) ||
      slug.length < 3 ||
      slug.length > 50
    )
      return;
    const ctrl = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(
          "/api/customer/availability?slug=" + encodeURIComponent(slug),
          {
            signal: ctrl.signal,
            cache: "no-store",
          },
        );
        const data = await response.json();
        if (!ctrl.signal.aborted)
          setResult({
            slug,
            message:
              response.ok && data.available
                ? "Tersedia saat diperiksa."
                : "Slug tidak tersedia.",
          });
      } catch {
        if (!ctrl.signal.aborted)
          setResult({ slug, message: "Pemeriksaan belum berhasil." });
      }
    }, 350);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [slug]);
  return (
    <small id="slug-hint">
      Alamat portal <code>/member/{slug}</code>
      <br />
      Gunakan 3–50 huruf kecil, angka, atau tanda hubung.
      <span role="status">
        {result?.slug === slug ? " " + result.message : ""}
      </span>
    </small>
  );
}
