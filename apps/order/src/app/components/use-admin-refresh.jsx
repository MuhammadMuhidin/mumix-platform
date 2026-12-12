'use client';

import { useEffect, useEffectEvent } from 'react';

export function useAdminRefresh(refresh, { polling, enabled = true, interval = 5000, onError = () => {}, onSuccess = () => {} }) {
  const run = useEffectEvent(refresh);
  const failed = useEffectEvent(onError);
  const succeeded = useEffectEvent(onSuccess);
  useEffect(() => {
    if (!enabled) return;
    let timer;
    let running = false;
    const dirtyDialogs = new WeakSet();
    function markDirty(event) {
      const dialog = event.target instanceof Element && event.target.closest('dialog[data-account-refresh][open]');
      if (dialog) dirtyDialogs.add(dialog);
    }
    function clearDirty(event) {
      if (event.target instanceof HTMLDialogElement) dirtyDialogs.delete(event.target);
    }
    document.addEventListener('input', markDirty, true);
    document.addEventListener('change', markDirty, true);
    document.addEventListener('close', clearDirty, true);
    const controller = new AbortController();
    const visible = () => document.visibilityState === 'visible' && navigator.onLine;
    function schedule() {
      clearTimeout(timer);
      if (polling && visible() && !controller.signal.aborted) timer = window.setTimeout(update, interval);
    }
    async function update() {
      if (running || controller.signal.aborted) return;
      const blockedDialog = Array.from(document.querySelectorAll('dialog[open]')).some(dialog =>
        !dialog.hasAttribute('data-account-refresh') || dirtyDialogs.has(dialog) ||
        dialog.querySelector('[data-account-editing="true"], .cash-inline-confirmation'));
      if (!visible() || blockedDialog || document.querySelector('[aria-busy="true"]') ||
          document.activeElement?.matches('form input, form textarea, [contenteditable="true"]')) {
        schedule();
        return;
      }
      clearTimeout(timer);
      running = true;
      try { await run(controller.signal); if (!controller.signal.aborted) succeeded(); }
      catch { if (!controller.signal.aborted) failed(); }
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
      document.removeEventListener('input', markDirty, true);
      document.removeEventListener('change', markDirty, true);
      document.removeEventListener('close', clearDirty, true);
      clearTimeout(timer);
      window.removeEventListener('focus', pauseOrRefresh);
      window.removeEventListener('online', pauseOrRefresh);
      window.removeEventListener('offline', pauseOrRefresh);
      document.removeEventListener('visibilitychange', pauseOrRefresh);
    };
  }, [enabled, interval, polling]);
}
