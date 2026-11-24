import { isIP } from 'node:net';
import { headers } from 'next/headers';

export async function trustedClientIp() {
  // Only enable when the ingress overwrites X-Real-IP on every request.
  if (process.env.TRUST_INGRESS_REAL_IP !== 'true') return undefined;
  const address = (await headers()).get('x-real-ip');
  return address && isIP(address) ? address : undefined;
}
