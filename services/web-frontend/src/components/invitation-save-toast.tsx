'use client';

import { useEffect, useState } from 'react';

export function InvitationSaveToast({ message }: { message: string }) {
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    const timeout = window.setTimeout(() => setVisible(false), 5000);
    return () => window.clearTimeout(timeout);
  }, []);

  return visible && (
    <div className="mumix-save-toast">
      <span aria-hidden="true">✓</span>
      <p role="status">{message}</p>
      <button type="button" className="quiet" aria-label="Tutup notifikasi" onClick={() => setVisible(false)}>×</button>
    </div>
  );
}
