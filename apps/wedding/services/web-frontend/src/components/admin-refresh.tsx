'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useTransition } from 'react';

export function AdminRefresh({ interval = 5000, polling = true }: { interval?: number; polling?: boolean } = {}) {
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

    const timer = polling ? window.setInterval(refresh, interval) : undefined;
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      if (timer !== undefined) window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [router, pending, startTransition, interval, polling]);

  return null;
}
