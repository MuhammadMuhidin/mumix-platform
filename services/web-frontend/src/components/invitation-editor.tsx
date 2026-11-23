'use client';

import { useActionState, useEffect, useRef, useState, type ChangeEvent } from 'react';
import { useRouter } from 'next/navigation';
import { uploadMedia } from '@/lib/upload-media';
import { ConfirmationDialog, useConfirmation } from './confirmation-dialog';
import type { FormAction } from './action-form';
import { blankEvent, type ThemeContent } from '@/themes/contract';

function initialFields(current: ThemeContent | undefined, initialSlug: string) {
  return {
    slug: initialSlug, bride: current?.bride ?? '', groom: current?.groom ?? '', story: current?.story ?? '',
    welcome: current?.welcome ?? '', prayer: current?.prayer ?? '',
    verseText: current?.verse?.text ?? '', verseTranslation: current?.verse?.translation ?? '',
    verseSource: current?.verse?.source ?? '',
    groomPhoto: current?.groomPhoto ?? '', bridePhoto: current?.bridePhoto ?? '',
    brideFather: current?.family.brideFather ?? '', brideMother: current?.family.brideMother ?? '', brideChildOrder: current?.family.brideChildOrder ?? '',
    groomFather: current?.family.groomFather ?? '', groomMother: current?.family.groomMother ?? '', groomChildOrder: current?.family.groomChildOrder ?? '',
    bank: current?.gift.bank ?? '', account: current?.gift.account ?? '', holder: current?.gift.holder ?? '',
    ...Object.fromEntries(['first', 'second'].flatMap((prefix, index) =>
      Object.entries(current?.events[index] ?? blankEvent)
        .map(([key, value]) => [`${prefix}${key[0].toUpperCase()}${key.slice(1)}`, value]))),
  };
}

export function InvitationEditor({ action, current, initialSlug, version, locked, orderId, orderVersion, photos }: {
  action: FormAction;
  current?: ThemeContent;
  initialSlug: string;
  version: number;
  locked: boolean;
  orderId: string;
  orderVersion: number;
  photos: { id: string }[];
}) {
  const { confirmSubmit, dialogProps } = useConfirmation();
  const [state, submit, pending] = useActionState(action, {});
  const router = useRouter();
  const uploadRunning = useRef(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [uploadedPhotos, setUploadedPhotos] = useState<string[]>([]);
  const photoIds = [...new Set([...photos.map(({ id }) => id), ...uploadedPhotos])];
  const [fields, setFields] = useState<Record<string, string>>(() => initialFields(current, initialSlug));
  const [initialSnapshot] = useState(() => JSON.stringify(fields));
  const draftKey = `mumix-invitation-draft:${orderId}:${version}`;
  const leaveDialog = useRef<HTMLDialogElement>(null);
  const leaveUrl = useRef<string | undefined>(undefined);
  const bypassLeaveGuard = useRef(false);
  const dirty = JSON.stringify(fields) !== initialSnapshot;

  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(draftKey);
      if (!saved) return;
      const parsed: unknown = JSON.parse(saved);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const timeout = window.setTimeout(() => {
          setFields((previous) => ({ ...previous, ...parsed as Record<string, string> }));
        });
        return () => window.clearTimeout(timeout);
      }
    } catch {
      // A damaged temporary draft is ignored.
    }
  }, [draftKey]);

  useEffect(() => {
    if (!dirty) return;
    try {
      sessionStorage.setItem(draftKey, JSON.stringify(fields));
    } catch {
      // The navigation guard still protects changes when session storage is unavailable.
    }
  }, [dirty, draftKey, fields]);

  useEffect(() => {
    if (!dirty) return;
    function warn(event: BeforeUnloadEvent) {
      if (bypassLeaveGuard.current) return;
      event.preventDefault();
      event.returnValue = '';
    }
    function intercept(event: MouseEvent) {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const target = event.target;
      if (!(target instanceof Element)) return;
      const anchor = target.closest<HTMLAnchorElement>('a[href]');
      const href = anchor?.getAttribute('href');
      if (!anchor || !href || href.startsWith('#') || anchor.target === '_blank') return;
      const destination = new URL(anchor.href, window.location.href);
      if (bypassLeaveGuard.current || destination.origin !== window.location.origin || destination.href === window.location.href) return;
      event.preventDefault();
      leaveUrl.current = destination.href;
      leaveDialog.current?.showModal();
    }
    window.addEventListener('beforeunload', warn);
    document.addEventListener('click', intercept, true);
    return () => {
      window.removeEventListener('beforeunload', warn);
      document.removeEventListener('click', intercept, true);
    };
  }, [dirty]);

  async function uploadPortrait(event: ChangeEvent<HTMLInputElement>, field: 'groomPhoto' | 'bridePhoto') {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || uploadRunning.current) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || !file.size || file.size > 5 * 1024 * 1024) {
      setUploadError('Pilih foto JPG, PNG, atau WebP dengan ukuran maksimal 5 MiB.');
      return;
    }
    uploadRunning.current = true;
    setUploading(true);
    setUploadError('');
    try {
      const id = await uploadMedia(orderId, orderVersion, file);
      setUploadedPhotos((previous) => [...previous, id]);
      setFields((previous) => ({ ...previous, [field]: id }));
      router.refresh();
    } catch (error) {
      setUploadError(error instanceof Error ? error.message : 'Unggahan gagal. Coba lagi.');
    } finally {
      uploadRunning.current = false;
      setUploading(false);
    }
  }

  function input(name: string) {
    return {
      name, value: fields[name],
      onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
        const value = event.target.value;
        setFields((previous) => ({ ...previous, [name]: value }));
      },
    };
  }

  return (
    <form action={submit} aria-busy={pending || uploading} onSubmit={(event) => {
      if (uploadRunning.current) {
        event.preventDefault();
        return;
      }
      const trigger = event.nativeEvent.submitter;
      if (trigger instanceof HTMLButtonElement && trigger.value === 'publish') confirmSubmit(event);
    }}>
      <fieldset disabled={pending || uploading}>
        <input name="expectedVersion" type="hidden" value={version} />
        <label>Alamat undangan (slug)<input {...input('slug')} readOnly={locked} required minLength={3}
          maxLength={60} pattern="[a-z0-9]+(?:-[a-z0-9]+)*" /></label>
        <div className="grid">
          <label>Nama mempelai perempuan<input {...input('bride')} maxLength={120} /></label>
          <label>Nama mempelai laki-laki<input {...input('groom')} maxLength={120} /></label>
        </div>
        <div className="grid">
          {(['groom', 'bride'] as const).map((person) => (
            <fieldset className="sub-panel" key={person}>
              <legend>Foto mempelai {person === 'groom' ? 'pria' : 'wanita'}</legend>
              <label>Unggah foto
                <input type="file" accept="image/jpeg,image/png,image/webp"
                  onChange={(event) => { void uploadPortrait(event, `${person}Photo`); }} />
              </label>
              <label>Pilih foto yang tersedia
                <select {...input(`${person}Photo`)}>
                  <option value="">Tanpa foto</option>
                  {photoIds.map((id, index) => <option key={id} value={id}>Foto {index + 1}</option>)}
                </select>
              </label>
            </fieldset>
          ))}
        </div>
        <fieldset className="sub-panel">
          <legend>Keluarga mempelai</legend>
          <div className="grid">
            <div>
              <h3>Keluarga mempelai perempuan</h3>
              <label>Nama ayah mempelai perempuan<input {...input('brideFather')} maxLength={120} /></label>
              <label>Nama ibu mempelai perempuan<input {...input('brideMother')} maxLength={120} /></label>
              <label>Anak ke-<input {...input('brideChildOrder')} maxLength={40} placeholder="contoh: pertama" /></label>
            </div>
            <div>
              <h3>Keluarga mempelai laki-laki</h3>
              <label>Nama ayah mempelai laki-laki<input {...input('groomFather')} maxLength={120} /></label>
              <label>Nama ibu mempelai laki-laki<input {...input('groomMother')} maxLength={120} /></label>
              <label>Anak ke-<input {...input('groomChildOrder')} maxLength={40} placeholder="contoh: kedua" /></label>
            </div>
          </div>
        </fieldset>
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
        <label>Ucapan sambutan<textarea {...input('welcome')} maxLength={1500} rows={3} /></label>
        <label>Doa pernikahan (opsional)<textarea {...input('prayer')} maxLength={1500} rows={3} /></label>
        <fieldset className="sub-panel">
          <legend>Ayat atau kutipan pernikahan (opsional)</legend>
          <p>Isi ketiga kolom jika ingin menampilkan kutipan. Kosongkan semuanya untuk menyembunyikan bagian ini.</p>
          <label>Teks ayat atau kutipan<textarea {...input('verseText')} maxLength={1600} rows={4} dir="auto" /></label>
          <label>Makna atau terjemahan<textarea {...input('verseTranslation')} maxLength={2000} rows={3} /></label>
          <label>Sumber ayat atau kutipan<input {...input('verseSource')} maxLength={150} placeholder="Contoh: QS. Ar-Rum (30): 21" /></label>
        </fieldset>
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
      {uploading && <p role="status">Mengunggah foto mempelai…</p>}
      {uploadError && <p className="error-text" role="alert">{uploadError}</p>}
      {state.error && <p className="error-text" role="alert">{state.error}</p>}
      {dirty && <p className="success-text" role="status">Perubahan tersimpan sementara di perangkat ini.</p>}
      {!locked && <ConfirmationDialog {...dialogProps} label="Publikasikan"
        message="Publikasikan undangan? Alamatnya akan dikunci." />}
      <dialog ref={leaveDialog} className="mumix-dialog" aria-labelledby="leave-title">
        <h2 id="leave-title">Simpan perubahan dulu?</h2>
        <p>Data undangan yang sedang kamu edit tersimpan sementara di perangkat ini.</p>
        <div className="actions">
          <button type="button" className="quiet" autoFocus onClick={() => leaveDialog.current?.close()}>Tetap di halaman</button>
          <button type="button" onClick={() => {
            if (!leaveUrl.current) return;
            bypassLeaveGuard.current = true;
            window.location.assign(leaveUrl.current);
          }}>Tinggalkan halaman</button>
        </div>
      </dialog>
    </form>
  );
}
