import type { Metadata } from 'next';
import { CashPasswordRecovery } from '../password-recovery';

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function Page() {
  return <CashPasswordRecovery mode="forgot" />;
}
