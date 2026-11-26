'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useTransition } from 'react';

export function AdminRefresh() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (pending) return;
    function refresh() {
      if (document.visibilityState !== 'visible' ||
          document.querySelector('dialog[open], form[aria-busy="true"]') ||
          document.activeElement?.closest('form')) return;
      startTransition(() => router.refresh());
    }

    const timer = window.setInterval(refresh, 5000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [router, pending, startTransition]);

  return null;
}
