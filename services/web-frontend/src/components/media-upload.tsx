'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { uploadMedia } from '@/lib/upload-media';
import { invitationLimits as limits } from '@/lib/invitation-limits';
import styles from './media-upload.module.css';

export type PhotoRole = 'coverPhoto' | 'groomPhoto' | 'bridePhoto';
export type EditorAsset = {
  id: string;
  kind: 'PHOTO' | 'VIDEO';
  replacing?: boolean;
  variants: { webp: string; openGraph: string } | { video: string } | null;
};

const rolesList: { key: PhotoRole; label: string }[] = [
  { key: 'coverPhoto', label: 'Foto Sampul' },
  { key: 'groomPhoto', label: 'Foto Mempelai Pria' },
  { key: 'bridePhoto', label: 'Foto Mempelai Wanita' },
];

function previewUrl(orderId: string, item: EditorAsset) {
  const revision = item.variants && ('webp' in item.variants ? item.variants.webp : item.variants.video);
  return `/api/orders/${orderId}/media/preview/${item.id}?v=${encodeURIComponent(revision || '')}`;
}

export function MediaUpload({ orderId, orderVersion, assets, roles, onRole, onBusy }: {
  orderId: string;
  orderVersion: number;
  assets: EditorAsset[];
  roles: Record<PhotoRole, string>;
  onRole: (role: PhotoRole, id: string) => void;
  onBusy: (busy: boolean) => void;
}) {
  const router = useRouter();
  const running = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [awaiting, setAwaiting] = useState<string[]>([]);
  const [preview, setPreview] = useState<EditorAsset | null>(null);
  const [picker, setPicker] = useState<PhotoRole | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const pickerDialog = useRef<HTMLDialogElement>(null);
  const photos = assets.filter(item => item.kind === 'PHOTO');
  const video = assets.find(item => item.kind === 'VIDEO');
  const gallery = photos.filter(item => !Object.values(roles).includes(item.id));
  const missing = awaiting.some(id => !assets.some(item => item.id === id));
  const processing = missing || assets.some(item => item.replacing || !item.variants);

  useEffect(() => {
    if (!processing) return;
    const interval = window.setInterval(() => router.refresh(), 3000);
    return () => window.clearInterval(interval);
  }, [processing, router]);

  function openPreview(item: EditorAsset) {
    setPreview(item);
    dialog.current?.showModal();
  }

  async function upload(event: ChangeEvent<HTMLInputElement>, role?: PhotoRole, previous?: EditorAsset) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || running.current) return;
    const isVideo = file.type === 'video/mp4';
    if ((previous && (previous.kind === 'VIDEO') !== isVideo)
      || (role && isVideo) || !['image/jpeg', 'image/png', 'image/webp', 'video/mp4'].includes(file.type)
      || !file.size || file.size > (isVideo ? limits.videoMiB : limits.photoMiB) * 1024 * 1024) {
      setError(`Pilih JPG, PNG, WebP maksimal ${limits.photoMiB} MiB atau MP4 maksimal ${limits.videoMiB} MiB sesuai jenis media.`);
      return;
    }
    if (!previous && !isVideo && (photos.length >= limits.photos || (!role && gallery.length >= limits.galleryPhotos))) {
      setError('Kuota foto penuh. Ganti foto yang tersedia atau pilih foto untuk sampul/mempelai.');
      return;
    }
    running.current = true;
    setBusy(true);
    onBusy(true);
    setError('');
    setMessage('');
    try {
      const id = await uploadMedia(orderId, orderVersion, file, previous?.id);
      if (!previous) setAwaiting(current => [...current, id]);
      if (role) onRole(role, id);
      setMessage(previous ? 'Pengganti diunggah. Media lama tetap tampil sampai versi baru selesai diproses.'
        : 'Media diunggah. Simpan detail undangan untuk menampilkannya.');
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unggahan gagal. Coba lagi.');
    } finally {
      running.current = false;
      setBusy(false);
      onBusy(false);
    }
  }

  function thumbnail(item: EditorAsset, label: string) {
    return item.variants ? (
      <button type="button" className={styles.thumbnail} onClick={() => openPreview(item)} aria-label={`Lihat ${label}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={previewUrl(orderId, item)} alt={label} loading="lazy" />
      </button>
    ) : <p className={styles.placeholder}>Sedang diproses…</p>;
  }

  function fileControl(label: string, accept: string, role?: PhotoRole, previous?: EditorAsset, disabled = false) {
    return <label className={styles.upload}>{label}
      <input aria-label={label} type="file" accept={accept} disabled={busy || missing || disabled || previous?.replacing}
        onChange={event => { void upload(event, role, previous); }} />
    </label>;
  }

  const imageTypes = 'image/jpeg,image/png,image/webp';
  return <fieldset className="sub-panel">
    <legend>Media Undangan</legend>
    <p>Setelah foto sampul atau mempelai baru siap dan pratinjau terlihat, klik Simpan agar foto tampil di undangan. Untuk undangan LIVE, perubahan detail tidak memerlukan publish ulang.</p>
    <p>{photos.length}/10 foto · {video ? 1 : 0}/1 video</p>
    <progress className={styles.progress} max={10} value={photos.length} aria-label="Kuota foto" />
    <p>1 sampul, 1 foto pria, 1 foto wanita, hingga 7 foto galeri. JPG, PNG, WebP maksimal 5 MiB; MP4 maksimal 50 MiB.</p>
    <p>{photos.length}/{limits.photos} foto · {video ? 1 : 0}/{limits.videos} video</p>
    <progress className={styles.progress} max={limits.photos} value={photos.length} aria-label="Kuota foto" />
    <p>1 sampul, 1 foto pria, 1 foto wanita, hingga {limits.galleryPhotos} foto galeri. JPG, PNG, WebP maksimal {limits.photoMiB} MiB; MP4 maksimal {limits.videoMiB} MiB.</p>
    <div className={styles.roles}>
      {rolesList.map(({ key, label }) => {
        const selected = photos.find(item => item.id === roles[key]);
        const shared = selected && Object.entries(roles).some(([other, id]) => other !== key && id === selected.id);
        return <section key={key} className={styles.slot}>
          <h3>{label}</h3>
          {selected ? thumbnail(selected, label) : <p className={styles.placeholder}>{roles[key] ? 'Memuat foto…' : 'Belum dipilih'}</p>}
          {fileControl(selected && !shared ? `Ganti ${label}` : `Unggah ${label}`, imageTypes, key,
            shared ? undefined : selected, (!selected || !!shared) && photos.length >= limits.photos)}
          <button type="button" className="quiet" disabled={busy || !gallery.some(item => item.variants && !item.replacing)} onClick={() => {
            setPicker(key); pickerDialog.current?.showModal();
          }}>Pilih dari Galeri</button>
          {selected?.replacing && <p role="status">Pengganti sedang diproses.</p>}
        </section>;
      })}
    </div>
    <h3>Galeri Foto ({gallery.length}/{limits.galleryPhotos})</h3>
    {gallery.length > limits.galleryPhotos && <p>Foto lama tetap disimpan. Pilih foto dari galeri untuk mengisi sampul dan mempelai.</p>}
    <div className={styles.gallery}>
      {gallery.map((item, index) => <section key={item.id} className={styles.slot}>
        {thumbnail(item, `foto galeri ${index + 1}`)}
        {fileControl(`Ganti foto galeri ${index + 1}`, imageTypes, undefined, item)}
        {item.replacing && <p role="status">Sedang diganti…</p>}
      </section>)}
    </div>
    {fileControl('Unggah foto galeri', imageTypes, undefined, undefined, photos.length >= limits.photos || gallery.length >= limits.galleryPhotos)}
    <h3>Video Pernikahan</h3>
    {video?.variants ? <video className={styles.video} controls preload="metadata" src={previewUrl(orderId, video)} /> : video && <p>Sedang diproses…</p>}
    {fileControl(video ? 'Ganti video' : 'Unggah video', 'video/mp4', undefined, video)}
    {busy && <p role="status">Mengunggah media…</p>}
    {error && <p className="error-text" role="alert">{error}</p>}
    {message && <p className="success-text" role="status">{message}</p>}
    <dialog ref={dialog} className="mumix-dialog" aria-label="Pratinjau foto" onClick={event => {
      if (event.target === event.currentTarget) dialog.current?.close();
    }}>
      {preview?.variants && (
        // eslint-disable-next-line @next/next/no-img-element
        <img className={styles.large} src={previewUrl(orderId, preview)} alt="Pratinjau foto" />
      )}
      <button type="button" onClick={() => dialog.current?.close()}>Tutup</button>
    </dialog>
    <dialog ref={pickerDialog} className="mumix-dialog" aria-label="Pilih foto dari galeri">
      <h3>Pilih foto dari galeri</h3>
      <div className={styles.gallery}>
        {gallery.filter(item => item.variants && !item.replacing).map((item, index) =>
          <button type="button" key={item.id} className={styles.thumbnail} aria-label={`Pilih foto galeri ${index + 1}`} onClick={() => {
            if (picker) onRole(picker, item.id);
            pickerDialog.current?.close();
          }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={previewUrl(orderId, item)} alt={`Foto galeri ${index + 1}`} />
          </button>)}
      </div>
      <button type="button" onClick={() => pickerDialog.current?.close()}>Batal</button>
    </dialog>
  </fieldset>;
}
