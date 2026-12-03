import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { z } from 'zod';
import { ApiError } from '@/shared/http';
import type { createObjectStore } from '@/shared/storage';

const run = promisify(execFile);
const maxDuration = 300;
const duration = z.coerce.number().positive().max(maxDuration);
const inputArgs = ['-protocol_whitelist', 'file', '-f', 'mp3'];

async function renderMusic(bytes: Buffer) {
  const directory = await mkdtemp(join(tmpdir(), 'wedding-music-'));
  try {
    const input = join(directory, 'source.mp3');
    const output = join(directory, 'track.mp3');
    await writeFile(input, bytes);
    const { stdout } = await run('ffprobe', [
      '-v', 'error', ...inputArgs, '-show_entries', 'format=duration', '-of', 'csv=p=0', input,
    ], { timeout: 5_000, maxBuffer: 64 * 1024 });
    duration.parse(stdout.trim());
    await run('ffmpeg', [
      '-nostdin', '-v', 'error', '-xerror', ...inputArgs, '-i', input,
      '-map', '0:a:0', '-map_metadata', '-1', '-map_chapters', '-1',
      '-ac', '2', '-ar', '44100', '-c:a', 'libmp3lame', '-b:a', '128k', '-threads', '1',
      '-t', String(maxDuration), output,
    ], { timeout: 20_000, maxBuffer: 64 * 1024 });
    return await readFile(output);
  } catch (error) {
    if (error instanceof z.ZodError || (error instanceof Error && 'code' in error && typeof error.code === 'number')) {
      throw new ApiError(422, 'INVALID_MUSIC', 'MP3 must be readable and at most five minutes');
    }
    throw new ApiError(503, 'STORAGE_UNAVAILABLE', 'Music processing is unavailable');
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

const key = (id: string) => `music/${id}.mp3`;

export function createMusicStorage(store: Pick<ReturnType<typeof createObjectStore>, 'putOnce' | 'presignDownload'>) {
  let uploading = false;
  return {
    async upload(id: string, bytes: Buffer) {
      if (uploading) throw new ApiError(503, 'MUSIC_UPLOAD_BUSY', 'Another music upload is processing');
      uploading = true;
      try {
        await store.putOnce(key(id), await renderMusic(bytes), 'audio/mpeg');
      } finally {
        uploading = false;
      }
    },
    resolve: (id: string) => store.presignDownload(key(id)),
  };
}
