'use client';

import { useRouter } from 'next/navigation';
import { useRef, useState, type FormEvent } from 'react';
import { z } from 'zod';
import { ConfirmationDialog, useConfirmation } from './confirmation-dialog';

const uploadError = z.object({ error: z.object({ message: z.string() }) });

export function MediaUpload({ orderId, orderVersion, assets }: {
  orderId: string;
  orderVersion: number;
  assets: { id: string; kind: 'PHOTO' | 'VIDEO' }[];
}) {
  const [status, setStatus] = useState({ pending: false, error: '', success: '' });
  const router = useRouter();
  const { open, dialogProps } = useConfirmation();
  const running = useRef(false);

  function handleUpload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (running.current) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const file = data.get('file');
    const replaces = data.get('replacesId');
    if (!(file instanceof File) || !file.size) return;
    if (typeof replaces === 'string' && replaces) {
      open(() => { void upload(form, file, replaces); });
    } else {
      void upload(form, file);
    }
  }

  async function upload(form: HTMLFormElement, file: File, replaces?: string) {
    running.current = true;
    setStatus({ pending: true, error: '', success: '' });
    try {
      const response = await fetch(`/api/orders/${orderId}/media`, {
        method: 'POST', body: file,
        headers: {
          'content-type': file.type || 'application/octet-stream',
          'x-order-version': String(orderVersion),
          ...(replaces ? { 'x-replaces-id': replaces } : {}),
        },
      });
      if (!response.ok) {
        const parsed = uploadError.safeParse(await response.json().catch(() => null));
        throw new Error(parsed.success ? parsed.data.error.message : 'Unggahan gagal. Coba lagi.');
      }
      form.reset();
      setStatus({ pending: false, error: '', success: 'Media terunggah.' });
      router.refresh();
    } catch (error) {
      setStatus({ pending: false, error: error instanceof Error ? error.message : 'Unggahan gagal.', success: '' });
    } finally {
      running.current = false;
    }
  }

  const photos = assets.filter(({ kind }) => kind === 'PHOTO').length;
  const videos = assets.length - photos;
  return (
    <section className="panel">
      <h2>Media</h2>
      <p>{photos}/10 foto · {videos}/1 video</p>
      <p>JPG, PNG, atau WebP hingga 5 MiB per foto. MP4 hingga 50 MiB.</p>
      <form onSubmit={handleUpload} aria-busy={status.pending}>
        <fieldset disabled={status.pending}>
          <label>Berkas foto atau video<input name="file" type="file" accept="image/jpeg,image/png,image/webp,video/mp4" required /></label>
          {assets.length > 0 && <label>Ganti media<select name="replacesId" defaultValue="">
            <option value="">Tambahkan berkas baru</option>
            {assets.map(({ id, kind }, index) => <option value={id} key={id}>{kind === 'PHOTO' ? 'Foto' : 'Video'} {index + 1}</option>)}
          </select></label>}
          <button type="submit">{status.pending ? 'Mengunggah…' : 'Unggah Media'}</button>
        </fieldset>
      </form>
      <ConfirmationDialog {...dialogProps} label="Ganti media" message="Ganti media yang sudah terunggah?" />
      {status.error && <p className="error-text" role="alert">{status.error}</p>}
      {status.success && <p className="success-text" role="status">{status.success}</p>}
    </section>
  );
}
