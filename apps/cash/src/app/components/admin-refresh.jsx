'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useEffectEvent, useTransition } from 'react';

export function useAdminRefresh(refresh, { polling, enabled = true, interval = 10000 }) {
  const run = useEffectEvent(refresh);
  useEffect(() => {
    if (!enabled) return;
    let timer;
    let running = false;
    const controller = new AbortController();
    const visible = () => document.visibilityState === 'visible' && navigator.onLine;
    function schedule() {
      clearTimeout(timer);
      if (polling && visible() && !controller.signal.aborted) timer = window.setTimeout(update, interval);
    }
    async function update() {
      if (running || controller.signal.aborted) return;
      if (!visible() || document.querySelector('dialog[open], [aria-busy="true"]') ||
          document.activeElement?.matches('form input, form textarea, [contenteditable="true"]')) {
        schedule();
        return;
      }
      clearTimeout(timer);
      running = true;
      try { await run(controller.signal); }
      catch { /* A background refresh keeps the last successful display. */ }
      finally { running = false; schedule(); }
    }
    function pauseOrRefresh() {
      if (visible()) void update();
      else clearTimeout(timer);
    }
    schedule();
    window.addEventListener('focus', pauseOrRefresh);
    window.addEventListener('online', pauseOrRefresh);
    window.addEventListener('offline', pauseOrRefresh);
    document.addEventListener('visibilitychange', pauseOrRefresh);
    return () => {
      controller.abort();
      clearTimeout(timer);
      window.removeEventListener('focus', pauseOrRefresh);
      window.removeEventListener('online', pauseOrRefresh);
      window.removeEventListener('offline', pauseOrRefresh);
      document.removeEventListener('visibilitychange', pauseOrRefresh);
    };
  }, [enabled, interval, polling]);
}

export function AdminRefresh({ interval = 5000, polling = true } = {}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  useAdminRefresh(() => startTransition(() => router.refresh()), { enabled: !pending, interval, polling });
  return null;
}
