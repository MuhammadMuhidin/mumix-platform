'use client';

import { useActionState, useEffect, useRef, useState, type ChangeEvent } from 'react';
import { InvitationSaveToast } from './invitation-save-toast';
import { MediaUpload, type EditorAsset, type PhotoRole } from './media-upload';
import { musicUrl, type CatalogTrack } from '@/lib/music';
import type { FormAction } from './action-form';
import { blankEvent, type ThemeContent } from '@/themes/contract';

function initialFields(current: ThemeContent | undefined, initialSlug: string, musicId: string) {
  return {
    musicId, slug: initialSlug, bride: current?.bride ?? '', groom: current?.groom ?? '', story: current?.story ?? '',
    welcome: current?.welcome ?? '', prayer: current?.prayer ?? '',
    verseText: current?.verse?.text ?? '', verseTranslation: current?.verse?.translation ?? '',
    verseSource: current?.verse?.source ?? '',
    groomPhoto: current?.groomPhoto ?? '', bridePhoto: current?.bridePhoto ?? '', coverPhoto: current?.coverPhoto ?? '',
    brideFather: current?.family.brideFather ?? '', brideMother: current?.family.brideMother ?? '', brideChildOrder: current?.family.brideChildOrder ?? '',
    groomFather: current?.family.groomFather ?? '', groomMother: current?.family.groomMother ?? '', groomChildOrder: current?.family.groomChildOrder ?? '',
    bank: current?.gift.bank ?? '', account: current?.gift.account ?? '', holder: current?.gift.holder ?? '',
    ...Object.fromEntries(['first', 'second'].flatMap((prefix, index) =>
      Object.entries({ ...blankEvent, ...current?.events[index] })
        .map(([key, value]) => [`${prefix}${key[0].toUpperCase()}${key.slice(1)}`, value]))),
  };
}

export function InvitationEditor({ action, current, initialSlug, version, orderId, orderVersion, assets, tracks, musicId }: {
  action: FormAction;
  current?: ThemeContent;
  initialSlug: string;
  version: number;
  orderId: string;
  orderVersion: number;
  assets: EditorAsset[];
  tracks: CatalogTrack[];
  musicId: string;
}) {
  const [state, submit, pending] = useActionState(action, {});
  const [uploading, setUploading] = useState(false);
  const [fields, setFields] = useState<Record<string, string>>(() => initialFields(current, initialSlug, musicId));
  const [initialSnapshot, setInitialSnapshot] = useState(() => JSON.stringify(fields));
  const [fieldVersion, setFieldVersion] = useState(version);
  // Revalidation can deliver a new saved version without remounting the editor.
  // Reconcile during render so the next submission never uses stale fields/version.
  if (version !== fieldVersion) {
    const next = initialFields(current, initialSlug, musicId);
    setFieldVersion(version);
    setFields(next);
    setInitialSnapshot(JSON.stringify(next));
  }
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
    if (state.savedVersion === undefined || state.previousVersion === undefined) return;
    try {
      sessionStorage.removeItem(`mumix-invitation-draft:${orderId}:${state.previousVersion}`);
    } catch {
      // Saving still succeeded if browser storage is unavailable.
    }
  }, [orderId, state.savedVersion, state.previousVersion]);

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

  function setPhoto(role: PhotoRole, id: string) {
    setFields(previous => ({ ...previous, [role]: id }));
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

  const selectedTrack = tracks.find(({ id }) => id === fields.musicId);
  const unavailableTrack = Boolean(fields.musicId && !selectedTrack);

  return (
    <form className="mumix-invitation-editor" action={submit} aria-busy={pending || uploading} onSubmit={(event) => {
      if (uploading) {
        event.preventDefault();
        return;
      }
    }}>
      <fieldset disabled={pending || uploading}>
        <input name="expectedVersion" type="hidden" value={version} />
        <fieldset className="sub-panel">
          <legend>Informasi undangan</legend>
        <label>Alamat undangan (slug)<input {...input('slug')} required minLength={3}
          maxLength={60} pattern="[a-z0-9]+(?:-[a-z0-9]+)*" /></label>
        <p className="mumix-editor-hint">Alamat dapat diubah selama draf, termasuk setelah review. Setelah publikasi, alamat terkunci permanen.</p>
        <div className="grid">
          <label>Nama mempelai perempuan<input {...input('bride')} maxLength={120} /></label>
          <label>Nama mempelai laki-laki<input {...input('groom')} maxLength={120} /></label>
        </div>
        </fieldset>
        <MediaUpload orderId={orderId} orderVersion={orderVersion} assets={assets}
          roles={{ coverPhoto: fields.coverPhoto, groomPhoto: fields.groomPhoto, bridePhoto: fields.bridePhoto }}
          onRole={setPhoto} onBusy={setUploading} />
        {(['coverPhoto', 'groomPhoto', 'bridePhoto'] as const).map(role =>
          <input key={role} type="hidden" name={role} value={fields[role] ?? ''} />)}
        <fieldset className="sub-panel">
          <legend>Musik</legend>
          <label>Trek
            <select className="field-control" {...input('musicId')}>
              <option value="">Tanpa musik</option>
              {unavailableTrack && <option value={fields.musicId} disabled>Trek tidak tersedia</option>}
              {tracks.map(({ id, title }) => <option key={id} value={id}>{title}</option>)}
            </select>
          </label>
          {unavailableTrack && <input type="hidden" name="musicId" value={fields.musicId} />}
          {selectedTrack && <audio key={selectedTrack.id} controls preload="none"
            aria-label={`Pratinjau ${selectedTrack.title}`} src={musicUrl('catalog', selectedTrack.id)} />}
          {(unavailableTrack || !tracks.length) && <p className="mumix-editor-hint">
            {unavailableTrack ? 'Pilih trek lain atau Tanpa musik sebelum publikasi.' : 'Katalog musik belum tersedia.'}
          </p>}
        </fieldset>
        <fieldset className="sub-panel">
          <legend>Keluarga mempelai</legend>
          <div className="grid">
            <div>
              <h3>Keluarga mempelai perempuan</h3>
              <label>Nama ayah mempelai perempuan<input {...input('brideFather')} maxLength={120} /></label>
              <label>Nama ibu mempelai perempuan<input {...input('brideMother')} maxLength={120} /></label>
              <label>Urutan anak<input {...input('brideChildOrder')} maxLength={40} placeholder="contoh: pertama, kedua, ketiga" /></label>
            </div>
            <div>
              <h3>Keluarga mempelai laki-laki</h3>
              <label>Nama ayah mempelai laki-laki<input {...input('groomFather')} maxLength={120} /></label>
              <label>Nama ibu mempelai laki-laki<input {...input('groomMother')} maxLength={120} /></label>
              <label>Urutan anak<input {...input('groomChildOrder')} maxLength={40} placeholder="contoh: pertama, kedua, ketiga" /></label>
            </div>
          </div>
        </fieldset>
        {(['first', 'second'] as const).map((prefix) => (
          <fieldset className="sub-panel" key={prefix}>
            <legend>{prefix === 'first' ? 'Acara utama' : 'Acara kedua (opsional)'}</legend>
            {prefix === 'second' && <p className="mumix-editor-hint">Jika hanya ada satu acara, kosongkan seluruh kolom acara kedua.</p>}
            <label>Nama acara<input {...input(`${prefix}Title`)} maxLength={120} /></label>
            <div className="grid">
              <label>Tanggal<input type="date" {...input(`${prefix}Date`)} /></label>
              <label>Waktu (WIB)<input type="time" {...input(`${prefix}Time`)} /></label>
            </div>
            <label>Lokasi<input {...input(`${prefix}Venue`)} maxLength={120} /></label>
            <label>Alamat lokasi<textarea {...input(`${prefix}Address`)} maxLength={300} /></label>
            <label>Link Google Maps (opsional)<input type="url" {...input(`${prefix}MapsUrl`)} maxLength={2048}
              placeholder="https://maps.app.goo.gl/..." /></label>
            <p className="mumix-editor-hint">Salin tautan melalui menu Bagikan di Google Maps.</p>
            {prefix === 'second' && <button type="button" className="quiet" onClick={() => {
              setFields(previous => ({ ...previous, ...Object.fromEntries(Object.keys(blankEvent).map(key => [`second${key[0].toUpperCase()}${key.slice(1)}`, ''])) }));
            }}>Kosongkan acara kedua</button>}
          </fieldset>
        ))}
        <fieldset className="sub-panel">
          <legend>Sambutan dan doa</legend>
          <label>Ucapan sambutan<textarea {...input('welcome')} maxLength={1500} rows={3} /></label>
          <label>Doa pernikahan (opsional)<textarea {...input('prayer')} maxLength={1500} rows={3} /></label>
        </fieldset>
        <fieldset className="sub-panel">
          <legend>Ayat atau kutipan pernikahan (opsional)</legend>
          <p className="mumix-editor-hint">Isi ketiga kolom atau kosongkan semuanya.</p>
          <label>Teks ayat atau kutipan<textarea {...input('verseText')} maxLength={1600} rows={4} dir="auto" /></label>
          <label>Makna atau terjemahan<textarea {...input('verseTranslation')} maxLength={2000} rows={3} /></label>
          <label>Sumber ayat atau kutipan<input {...input('verseSource')} maxLength={150} placeholder="Contoh: QS. Ar-Rum (30): 21" /></label>
        </fieldset>
        <fieldset className="sub-panel">
          <legend>Kisah cinta</legend>
          <label>Kisah cinta<textarea {...input('story')} maxLength={3000} rows={4} /></label>
        </fieldset>
        <fieldset className="sub-panel">
          <legend>Rekening hadiah (opsional)</legend>
          <label>Bank<input {...input('bank')} maxLength={120} /></label>
          <label>Nomor rekening<input {...input('account')} maxLength={120} /></label>
          <label>Nama pemilik rekening<input {...input('holder')} maxLength={120} /></label>
        </fieldset>
        <div className="actions mumix-editor-actions">
          <button type="submit" name="intent" value="save">{pending ? 'Memproses…' : 'Simpan'}</button>
          <button type="submit" name="intent" value="review">Review</button>
        </div>
      </fieldset>
      {state.success && state.savedVersion !== undefined && <InvitationSaveToast key={state.savedVersion} message={state.success} />}
      {state.error && <p className="error-text" role="alert">{state.error}</p>}
      {dirty && <p className="success-text" role="status">Perubahan tersimpan sementara di perangkat ini.</p>}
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
