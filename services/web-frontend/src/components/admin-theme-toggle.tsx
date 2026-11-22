'use client';

import { useActionState } from 'react';
import { ConfirmationDialog, useConfirmation } from './confirmation-dialog';
import type { FormAction } from './action-form';

export function AdminThemeToggle({ themeId, name, active, version, draftCount, liveCount, action }: {
  themeId: string; name: string; active: boolean; version: number;
  draftCount: number; liveCount: number; action: FormAction;
}) {
  const [state, submit, pending] = useActionState(action, {});
  const { confirmSubmit, dialogProps } = useConfirmation();
  const inUse = draftCount + liveCount > 0;
  const blocked = active && inUse;
  return <form action={submit} onSubmit={active ? confirmSubmit : undefined} aria-busy={pending}>
    <input type="hidden" name="themeId" value={themeId} />
    <input type="hidden" name="expectedVersion" value={version} />
    <input type="hidden" name="active" value={String(!active)} />
    <button type="submit" role="switch" aria-checked={active} aria-label={`Status ${name}`}
      className={`mumix-theme-switch ${active ? 'mumix-theme-switch--on' : ''}`}
      disabled={pending || blocked}>
      <span className="mumix-theme-switch-track" aria-hidden="true"><span /></span>
      {pending ? 'Memproses…' : active ? 'Aktif' : 'Nonaktif'}
    </button>
    {blocked && <p className="mumix-theme-switch-hint" role="status">
      Tidak dapat dinonaktifkan karena masih ada {draftCount} pesanan Draf dan {liveCount} undangan LIVE.
    </p>}
    {state.error && <p className="error-text" role="alert">{state.error}</p>}
    {state.success && <p className="success-text" role="status">{state.success}</p>}
    {active && <ConfirmationDialog {...dialogProps} label="Nonaktifkan tema"
      message={`Nonaktifkan ${name}? Tema tidak akan muncul di katalog atau menerima pesanan baru. Riwayat undangan tetap disimpan.`} />}
  </form>;
}
