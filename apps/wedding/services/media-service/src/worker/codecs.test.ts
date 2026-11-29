import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { expect, it } from 'vitest';
import sharp from 'sharp';
import { renderPhoto, renderVideo, validateUpload } from '@/shared/codecs';

const run = promisify(execFile);

it('verifies MP4 content and transcodes to 1280×720 H.264 with FFmpeg', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'media-fixture-'));
  try {
    const input = join(directory, 'input.mp4');
    await run('ffmpeg', [
      '-v', 'error', '-f', 'lavfi', '-i', 'color=blue:size=320x240:rate=10:duration=0.2',
      '-c:v', 'libx264', '-threads', '1', input,
    ]);
    const original = await readFile(input);
    await expect(validateUpload(original, 'video/mp4')).resolves.toBeUndefined();
    await expect(validateUpload(Buffer.from('not a video'), 'video/mp4')).rejects.toMatchObject({ code: 'INVALID_MEDIA' });

    const output = join(directory, 'output.mp4');
    await writeFile(output, await renderVideo(original));
    const { stdout } = await run('ffprobe', [
      '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=codec_name,width,height',
      '-of', 'json', output,
    ]);
    expect(JSON.parse(stdout)).toMatchObject({ streams: [{ codec_name: 'h264', width: 1280, height: 720 }] });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}, 15_000);

it.each([
  [3200, 1600, 2560, 1280],
  [1600, 3200, 1280, 2560],
  [640, 480, 640, 480],
])('preserves photo proportions without upscaling %ix%i', async (width, height, expectedWidth, expectedHeight) => {
  const input = await sharp({ create: { width, height, channels: 3, background: '#ad9380' } }).jpeg().toBuffer();
  const { webp, openGraph } = await renderPhoto(input);
  expect(await sharp(webp).metadata()).toMatchObject({ format: 'webp', width: expectedWidth, height: expectedHeight });
  expect(await sharp(openGraph).metadata()).toMatchObject({ format: 'jpeg', width: 1200, height: 630 });
  expect(openGraph.length).toBeLessThan(300_000);
}, 15_000);
