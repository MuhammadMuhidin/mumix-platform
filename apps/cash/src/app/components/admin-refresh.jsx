'use client';

import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import { useAdminRefresh } from './use-admin-refresh';

export function AdminRefresh({ interval = 5000, polling = true } = {}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  useAdminRefresh(() => startTransition(() => router.refresh()), { enabled: !pending, interval, polling });
  return null;
}
