'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';

const subscribe = () => () => {};
const clientSnapshot = () => true;
const serverSnapshot = () => false;

export function InvitationSaveToast({ message }: { message: string }) {
  const [visible, setVisible] = useState(true);
  const mounted = useSyncExternalStore(subscribe, clientSnapshot, serverSnapshot);

  useEffect(() => {
    const timeout = window.setTimeout(() => setVisible(false), 5000);
    return () => window.clearTimeout(timeout);
  }, []);

  if (!mounted || !visible) return null;
  // Escape dashboard scroll/reveal stacking contexts and anchor to the viewport.
  return createPortal(
    <div className="mumix-save-toast">
      <span aria-hidden="true">✓</span>
      <p role="status">{message}</p>
      <button type="button" className="quiet" aria-label="Tutup notifikasi" onClick={() => setVisible(false)}>×</button>
    </div>,
    document.body,
  );
}
