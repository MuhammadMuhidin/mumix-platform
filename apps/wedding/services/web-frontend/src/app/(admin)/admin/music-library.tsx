import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import { ActionForm } from '@/components/action-form';
import { call } from '@/lib/backend';
import { musicTrack, musicUrl } from '@/lib/music';
import { updateTrackStatus, uploadTrack } from './music-actions';

const statuses = {
  PENDING: 'Unggahan belum selesai', REJECTED: 'Berkas ditolak', DRAFT: 'Draf', ACTIVE: 'Aktif', ARCHIVED: 'Diarsipkan', BLOCKED: 'Diblokir',
};

export async function MusicLibrary({ session }: { session: { token: string; requestId: string } }) {
  const tracks = (await call('invitation', '/admin/music', z.array(musicTrack), session))
    .filter((track) => track.status !== 'REJECTED');
  return <>
    <section className="panel" aria-labelledby="music-upload-heading">
      <h2 id="music-upload-heading">Unggah trek</h2>
      <ActionForm action={uploadTrack.bind(null, randomUUID())} label="Unggah MP3">
        <label>Judul<input name="title" required maxLength={120} /></label>
        <label>Sumber dan izin penggunaan<textarea name="license" required maxLength={500} rows={2} /></label>
        <label>MP3 (maks. 5 MiB, 5 menit)<input name="file" type="file" accept="audio/mpeg,.mp3" required /></label>
      </ActionForm>
    </section>
    <section className="panel mumix-music-library" aria-labelledby="music-tracks-heading">
      <h2 id="music-tracks-heading">Trek</h2>
      {tracks.length === 0 ? <p>Belum ada trek.</p> : <ul className="records">
        {tracks.map(({ id, title, license, status }) => <li key={id}>
          <strong>{title}</strong>
          <span>{statuses[status]}</span>
          <span>{license}</span>
          {(status === 'DRAFT' || status === 'ACTIVE') && (
            <audio aria-label={`Pratinjau ${title}`} controls preload="none" src={musicUrl('catalog', id)} />
          )}
          {status === 'PENDING' && <details>
            <summary>Ulangi unggahan</summary>
            <ActionForm action={uploadTrack.bind(null, id)} label="Unggah ulang">
              <input type="hidden" name="title" value={title} />
              <input type="hidden" name="license" value={license} />
              <label>Pilih kembali MP3 yang sama<input name="file" type="file" accept="audio/mpeg,.mp3" required /></label>
            </ActionForm>
          </details>}
          {status === 'DRAFT' && <ActionForm action={updateTrackStatus.bind(null, id, 'ACTIVE')} label="Aktifkan" />}
          {status === 'ACTIVE' && <ActionForm action={updateTrackStatus.bind(null, id, 'ARCHIVED')} label="Arsipkan" />}
          {(status === 'ACTIVE' || status === 'ARCHIVED') && <ActionForm
            action={updateTrackStatus.bind(null, id, 'BLOCKED')} label="Blokir pemutaran"
            confirmation="Pemutaran trek ini akan dihentikan untuk DEMO dan undangan LIVE. Tindakan ini permanen." />}
        </li>)}
      </ul>}
    </section>
  </>;
}
