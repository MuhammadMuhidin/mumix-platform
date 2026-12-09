import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import type { FastifyBaseLogger } from 'fastify';
import { ApiError } from '@/shared/http';
import type { createObjectStore } from '@/shared/storage';

const run = promisify(execFile);
const maxDuration = 300;
const sampleRate = 44100;
const bytesPerSecond = sampleRate * 2 * 2;
const inputArgs = ['-protocol_whitelist', 'file', '-f', 'mp3'];
type MusicLogger = Pick<FastifyBaseLogger, 'warn'>;
type Stage = 'probe' | 'decode' | 'encode';

async function runStage(stage: Stage, args: string[], timeout: number, directory: string, log: MusicLogger) {
  const started = performance.now();
  try {
    return await run(stage === 'probe' ? 'ffprobe' : 'ffmpeg', args, {
      timeout, killSignal: 'SIGKILL', maxBuffer: 64 * 1024,
    });
  } catch (error) {
    const failure = error as { code?: unknown; killed?: unknown; signal?: unknown; stderr?: unknown };
    const stderr = typeof failure.stderr === 'string'
      ? failure.stderr.replaceAll(directory, '[temporary]').replace(/\p{Cc}/gu, ' ').slice(0, 512)
      : '';
    const timedOut = failure.killed === true && failure.signal === 'SIGKILL'
      && failure.code !== 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER';
    const infrastructure = typeof failure.code !== 'number' || failure.code !== 1
      || /permission denied|no space left|input\/output error|cannot allocate memory|error loading shared library|resource temporarily unavailable|no such file or directory|read-only file system/i.test(stderr);
    const result = timedOut
      ? new ApiError(503, 'MUSIC_TIMEOUT', 'Music processing timed out')
      : stage === 'encode'
        ? new ApiError(503, 'MUSIC_ENCODE', 'MP3 encoding failed')
        : infrastructure
          ? new ApiError(503, 'STORAGE_UNAVAILABLE', 'Music processing is unavailable')
          : stage === 'probe'
            ? new ApiError(422, 'MUSIC_FORMAT', 'The file is not a readable MP3')
            : new ApiError(422, 'MUSIC_DECODE', 'MP3 audio could not be decoded');
    log.warn({ stage, code: result.code, timeoutMs: timeout, elapsedMs: Math.round(performance.now() - started), exitCode: failure.code, signal: failure.signal, diagnostic: stderr }, 'Music processing failed');
    throw result;
  }
}

async function renderMusic(bytes: Buffer, log: MusicLogger) {
  const directory = await mkdtemp(join(tmpdir(), 'wedding-music-'));
  try {
    const input = join(directory, 'source.mp3');
    const decoded = join(directory, 'audio.pcm');
    const output = join(directory, 'track.mp3');
    await writeFile(input, bytes);
    const { stdout } = await runStage('probe', [
      '-v', 'error', ...inputArgs, '-select_streams', 'a:0',
      '-show_entries', 'stream=codec_name', '-of', 'csv=p=0', input,
    ], 5_000, directory, log);
    if (stdout.trim() !== 'mp3') {
      log.warn({ stage: 'probe', code: 'MUSIC_FORMAT' }, 'MP3 audio stream not found');
      throw new ApiError(422, 'MUSIC_FORMAT', 'The file is not a readable MP3');
    }

    // Measure decoded audio, not the potentially inaccurate VBR duration estimate.
    // Decode at most one extra second; bound temporary PCM storage to about 51 MiB.
    await runStage('decode', [
      '-nostdin', '-v', 'error', '-xerror', ...inputArgs, '-threads', '1', '-i', input,
      '-map', '0:a:0', '-map_metadata', '-1', '-map_chapters', '-1',
      '-ac', '2', '-ar', String(sampleRate), '-c:a', 'pcm_s16le', '-threads', '1',
      '-t', String(maxDuration + 1), '-fs', String((maxDuration + 1) * bytesPerSecond),
      '-f', 's16le', decoded,
    ], 15_000, directory, log);
    const { size } = await stat(decoded);
    if (!size || size % 4 !== 0) {
      log.warn({ stage: 'decode', code: 'MUSIC_DECODE' }, 'No complete decoded audio samples');
      throw new ApiError(422, 'MUSIC_DECODE', 'MP3 audio could not be decoded');
    }
    if (size > maxDuration * bytesPerSecond) {
      log.warn({ stage: 'decode', code: 'MUSIC_DURATION' }, 'Decoded audio exceeds the duration limit');
      throw new ApiError(422, 'MUSIC_DURATION', 'MP3 must be at most five minutes');
    }
    await runStage('encode', [
      '-nostdin', '-v', 'error', '-xerror', '-protocol_whitelist', 'file',
      '-f', 's16le', '-ar', String(sampleRate), '-ac', '2', '-i', decoded,
      '-map_metadata', '-1', '-map_chapters', '-1',
      '-c:a', 'libmp3lame', '-b:a', '128k', '-threads', '1',
      '-t', String(maxDuration), output,
    ], 40_000, directory, log);
    const result = await readFile(output);
    if (!result.length || result.length > 5 * 1024 * 1024) {
      log.warn({ stage: 'encode', code: 'MUSIC_ENCODE' }, 'Encoded MP3 is empty or exceeds the storage limit');
      throw new ApiError(503, 'MUSIC_ENCODE', 'MP3 encoding failed');
    }
    return result;
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

const key = (id: string) => `music/${id}.mp3`;

export function createMusicStorage(
  store: Pick<ReturnType<typeof createObjectStore>, 'putOnce' | 'presignDownload' | 'musicExists'>,
  scan: (bytes: Buffer) => Promise<void>,
) {
  let uploading = false;
  return {
    async upload(id: string, bytes: Buffer, log: MusicLogger) {
      if (uploading) throw new ApiError(503, 'MUSIC_UPLOAD_BUSY', 'Another music upload is processing');
      uploading = true;
      try {
        // An earlier attempt may have stored the validated object but lost its response.
        // The invitation reservation binds this ID to the original file hash.
        try {
          if (await store.musicExists(key(id))) return;
        } catch (error) {
          log.warn({ stage: 'storage-check', errorName: error instanceof Error ? error.name : 'UnknownError' }, 'Music storage check failed');
          throw new ApiError(503, 'STORAGE_UNAVAILABLE', 'Music storage is unavailable');
        }
        try {
          await scan(bytes);
        } catch (error) {
          if (error instanceof ApiError && error.statusCode === 503) {
            log.warn({ stage: 'scan', code: error.code }, 'Music scanner unavailable');
            throw new ApiError(503, 'MUSIC_SCANNER_UNAVAILABLE', 'Music scanner is unavailable');
          }
          throw error;
        }
        const rendered = await renderMusic(bytes, log);
        try {
          await store.putOnce(key(id), rendered, 'audio/mpeg');
        } catch (error) {
          log.warn({ stage: 'storage-write', errorName: error instanceof Error ? error.name : 'UnknownError' }, 'Music storage write failed');
          throw new ApiError(503, 'STORAGE_UNAVAILABLE', 'Music storage is unavailable');
        }
      } finally {
        uploading = false;
      }
    },
    resolve: (id: string) => store.presignDownload(key(id)),
  };
}
