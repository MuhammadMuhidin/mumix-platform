'use client';

import { useActionState, useState, type ChangeEvent } from 'react';
import { ConfirmationDialog, useConfirmation } from './confirmation-dialog';
import type { FormAction } from './action-form';
import { blankEvent, type ThemeContent } from '@/themes/contract';

export function InvitationEditor({ action, current, initialSlug, version, locked }: {
  action: FormAction;
  current?: ThemeContent;
  initialSlug: string;
  version: number;
  locked: boolean;
}) {
  const { confirmSubmit, dialogProps } = useConfirmation();
  const [state, submit, pending] = useActionState(action, {});
  const [fields, setFields] = useState<Record<string, string>>(() => ({
    slug: initialSlug, bride: current?.bride ?? '', groom: current?.groom ?? '', story: current?.story ?? '',
    bank: current?.gift.bank ?? '', account: current?.gift.account ?? '', holder: current?.gift.holder ?? '',
    ...Object.fromEntries(['first', 'second'].flatMap((prefix, index) =>
      Object.entries(current?.events[index] ?? blankEvent)
        .map(([key, value]) => [`${prefix}${key[0].toUpperCase()}${key.slice(1)}`, value]))),
  }));

  function input(name: string) {
    return {
      name, value: fields[name],
      onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
        const value = event.target.value;
        setFields((previous) => ({ ...previous, [name]: value }));
      },
    };
  }

  return (
    <form action={submit} aria-busy={pending} onSubmit={(event) => {
      const trigger = event.nativeEvent.submitter;
      if (trigger instanceof HTMLButtonElement && trigger.value === 'publish') confirmSubmit(event);
    }}>
      <fieldset disabled={pending}>
        <input name="expectedVersion" type="hidden" value={version} />
        <label>Alamat undangan (slug)<input {...input('slug')} readOnly={locked} required minLength={3}
          maxLength={60} pattern="[a-z0-9]+(?:-[a-z0-9]+)*" /></label>
        <div className="grid">
          <label>Nama mempelai perempuan<input {...input('bride')} maxLength={120} /></label>
          <label>Nama mempelai laki-laki<input {...input('groom')} maxLength={120} /></label>
        </div>
        {(['first', 'second'] as const).map((prefix) => (
          <fieldset className="sub-panel" key={prefix}>
            <legend>{prefix === 'first' ? 'Acara utama' : 'Acara kedua (opsional)'}</legend>
            <label>Nama acara<input {...input(`${prefix}Title`)} maxLength={120} /></label>
            <div className="grid">
              <label>Tanggal<input type="date" {...input(`${prefix}Date`)} /></label>
              <label>Waktu (WIB)<input type="time" {...input(`${prefix}Time`)} /></label>
            </div>
            <label>Lokasi<input {...input(`${prefix}Venue`)} maxLength={120} /></label>
            <label>Alamat lokasi<textarea {...input(`${prefix}Address`)} maxLength={300} /></label>
          </fieldset>
        ))}
        <label>Kisah cinta<textarea {...input('story')} maxLength={3000} rows={4} /></label>
        <fieldset className="sub-panel">
          <legend>Rekening hadiah (opsional)</legend>
          <label>Bank<input {...input('bank')} maxLength={120} /></label>
          <label>Nomor rekening<input {...input('account')} maxLength={120} /></label>
          <label>Nama pemilik rekening<input {...input('holder')} maxLength={120} /></label>
        </fieldset>
        <div className="actions">
          <button type="submit" name="intent" value="save">{pending ? 'Memproses…' : 'Simpan'}</button>
          {!locked && <button type="submit" name="intent" value="publish">Publish</button>}
        </div>
      </fieldset>
      {state.error && <p className="error-text" role="alert">{state.error}</p>}
      {!locked && <ConfirmationDialog {...dialogProps} label="Publikasikan"
        message="Publikasikan undangan? Alamatnya akan dikunci." />}
    </form>
  );
}
