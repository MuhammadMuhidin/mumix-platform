'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { useAdminRefresh } from './use-admin-refresh';

export function AdminRefresh({ interval = 5000, polling = true } = {}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [failed, setFailed] = useState(false);
  useAdminRefresh(() => startTransition(() => router.refresh()), { enabled: !pending, interval, polling, onError: () => setFailed(true), onSuccess: () => setFailed(false) });
  return failed ? <p role="alert">Status belum dapat diperbarui. Sistem akan mencoba lagi.</p> : null;
}
