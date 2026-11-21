export function contentSecurityPolicy(nonce?: string) {
  const scripts = ["'self'"];
  const styles = ["'self'"];
  if (nonce) {
    scripts.push(`'nonce-${nonce}'`, "'strict-dynamic'");
    styles.push(`'nonce-${nonce}'`);
  }
  if (process.env.NODE_ENV === 'development') {
    scripts.push("'unsafe-eval'");
    styles.push("'unsafe-inline'");
  }
  return [
    "default-src 'self'",
    `script-src ${scripts.join(' ')}`,
    `style-src ${styles.join(' ')}`,
    "img-src 'self' data:",
    "object-src 'none'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
    "form-action 'self'",
  ].join('; ');
}
