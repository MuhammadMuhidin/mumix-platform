export function legacyHostRedirect(currentUrl, host, canonicalBase, legacyHosts) {
  const hostname = (host ?? "").trim().toLowerCase().split(",")[0].split(":")[0];
  if (!legacyHosts.includes(hostname)) return null;
  const source = new URL(currentUrl);
  const target = new URL(canonicalBase);
  target.pathname = source.pathname;
  target.search = source.search;
  return target.href;
}
