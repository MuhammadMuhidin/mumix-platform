import type { Metadata } from 'next';
import { CashPasswordRecovery } from '../password-recovery';

// Recovery pages must render per request to match the proxy's CSP nonce.
export const dynamic = 'force-dynamic';
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function Page() {
  return <CashPasswordRecovery mode="change" />;
}
