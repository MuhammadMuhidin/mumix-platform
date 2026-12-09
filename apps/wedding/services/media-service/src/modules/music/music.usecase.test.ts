import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { expect, it, vi } from 'vitest';
import { createMusicStorage } from './music.usecase';
import { ApiError } from '@/shared/http';

const run = promisify(execFile);
const id = '00000000-0000-4000-8000-000000000301';

function fixture() {
  const store = {
    musicExists: vi.fn(async () => false),
    putOnce: vi.fn<(...args: [string, Buffer, string]) => Promise<void>>(async () => {}),
    presignDownload: vi.fn(async () => ({ url: 'https://example.test/music' })),
  };
  const scan = vi.fn(async () => {});
  const log = { warn: vi.fn() };
  return { store, scan, log, music: createMusicStorage(store, scan) };
}

async function generate(directory: string, seconds: number) {
  const input = join(directory, 'input.mp3');
  await run('ffmpeg', [
    '-nostdin', '-v', 'error', '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=mono',
    '-t', String(seconds), '-c:a', 'libmp3lame', '-b:a', '32k', '-threads', '1', input,
  ], { timeout: 15_000 });
  return readFile(input);
}

it.each([1, 300])('scans and encodes %i seconds of valid MP3 audio using the actual FFmpeg pipeline', async (seconds) => {
  const directory = await mkdtemp(join(tmpdir(), 'music-test-'));
  try {
    const { music, store, scan, log } = fixture();
    const input = await generate(directory, seconds);
    await music.upload(id, input, log);
    expect(scan).toHaveBeenCalledWith(input);
    expect(store.putOnce).toHaveBeenCalledTimes(1);
    const output = store.putOnce.mock.calls[0]?.[1];
    if (!output) throw new Error('Missing encoded MP3');
    const path = join(directory, 'result.mp3');
    await writeFile(path, output);
    const { stdout } = await run('ffprobe', [
      '-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=codec_name,sample_rate,channels',
      '-of', 'json', path,
    ]);
    expect(JSON.parse(stdout)).toMatchObject({ streams: [{ codec_name: 'mp3', sample_rate: '44100', channels: 2 }] });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}, 30_000);

it('rejects an invalid file without storing it, then releases the upload lock', async () => {
  const { music, store, log } = fixture();
  await expect(music.upload(id, Buffer.from('not an mp3'), log)).rejects.toMatchObject({ code: 'MUSIC_FORMAT' });
  expect(store.putOnce).not.toHaveBeenCalled();
  expect(log.warn).toHaveBeenCalled();
  store.musicExists.mockResolvedValueOnce(true);
  await expect(music.upload(id, Buffer.from('same reserved bytes'), log)).resolves.toBeUndefined();
});

it('rejects decoded audio beyond five minutes even when the input fits the byte limit', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'music-test-'));
  try {
    const { music, store, log } = fixture();
    const input = await generate(directory, 301);
    expect(input.length).toBeLessThan(5 * 1024 * 1024);
    await expect(music.upload(id, input, log)).rejects.toMatchObject({ code: 'MUSIC_DURATION' });
    expect(store.putOnce).not.toHaveBeenCalled();
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}, 30_000);

it('recovers an already stored reservation without overwriting or reprocessing audio', async () => {
  const { music, store, scan, log } = fixture();
  store.musicExists.mockResolvedValueOnce(true);
  await music.upload(id, Buffer.from('same reserved bytes'), log);
  expect(scan).not.toHaveBeenCalled();
  expect(store.putOnce).not.toHaveBeenCalled();
});

it('reports scanner outages separately, does not store the file and permits retry', async () => {
  const { music, store, scan, log } = fixture();
  scan.mockRejectedValueOnce(new ApiError(503, 'SERVICE_UNAVAILABLE', 'Scanner unavailable'));
  await expect(music.upload(id, Buffer.from('test bytes'), log)).rejects.toMatchObject({ code: 'MUSIC_SCANNER_UNAVAILABLE' });
  expect(store.putOnce).not.toHaveBeenCalled();
  expect(log.warn).toHaveBeenCalledWith(expect.objectContaining({ stage: 'scan' }), expect.any(String));
  store.musicExists.mockResolvedValueOnce(true);
  await expect(music.upload(id, Buffer.from('test bytes'), log)).resolves.toBeUndefined();
});
