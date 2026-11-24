import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import sharp from 'sharp';
import { z } from 'zod';
import { ApiError } from '@/shared/http';

const run = promisify(execFile);
const photoFormats = new Map([
  ['image/jpeg', 'jpeg'], ['image/png', 'png'], ['image/webp', 'webp'],
]);
const maxPhotoPixels = 24_000_000;
const maxVideoSeconds = 180;
const maxVideoDimension = 4096;
const probeSchema = z.object({
  streams: z.array(z.object({
    codec_type: z.string(), width: z.int().positive().optional(), height: z.int().positive().optional(),
    disposition: z.object({ attached_pic: z.number() }).optional(),
  })),
  format: z.object({ duration: z.coerce.number().positive().max(maxVideoSeconds), tags: z.object({ major_brand: z.string() }) }),
});
const mp4Brand = /^(?:isom|iso[2-9]|mp4[12]|avc[13]|M4V |MSNV|dash|cmf[cs]|hvc1|hev1|av01|F4V )$/;
const videoInput = ['-protocol_whitelist', 'file', '-f', 'mov', '-enable_drefs', '0'];

async function withVideoFile<T>(bytes: Buffer, runVideo: (input: string, directory: string) => Promise<T>) {
  const directory = await mkdtemp(join(tmpdir(), 'wedding-media-'));
  try {
    const input = join(directory, 'original.mp4');
    await writeFile(input, bytes);
    return await runVideo(input, directory);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

export async function validateUpload(bytes: Buffer, contentType: string) {
  try {
    if (contentType === 'video/mp4') {
      await withVideoFile(bytes, async (input) => {
        const { stdout } = await run('ffprobe', [
          '-v', 'error', ...videoInput, '-show_entries',
          'format=duration:format_tags=major_brand:stream=codec_type,width,height:stream_disposition=attached_pic',
          '-of', 'json', input,
        ], { timeout: 5000 });
        const video = probeSchema.parse(JSON.parse(stdout));
        if (video.streams.some((stream) => (stream.width ?? 0) > maxVideoDimension || (stream.height ?? 0) > maxVideoDimension)) {
          throw new Error('Video dimensions exceed limit');
        }
        if (!mp4Brand.test(video.format.tags.major_brand) || !video.streams.some((stream) =>
          stream.codec_type === 'video' && stream.width && stream.height && !stream.disposition?.attached_pic)) {
          throw new Error('Invalid MP4 video');
        }
      });
    } else {
      const image = sharp(bytes, { failOn: 'warning', limitInputPixels: maxPhotoPixels });
      if ((await image.metadata()).format !== photoFormats.get(contentType)) throw new Error('Invalid photo type');
      await image.stats();
    }
  } catch {
    throw new ApiError(422, 'INVALID_MEDIA', 'Uploaded file is invalid or has the wrong format');
  }
}

export async function renderPhoto(bytes: Buffer) {
  const image = sharp(bytes, { limitInputPixels: maxPhotoPixels }).rotate();
  const webp = await image.clone().resize(2560, 2560, { fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 90 }).toBuffer();

  const og = image.resize(1200, 630, { fit: 'cover' }).flatten({ background: '#ffffff' });
  for (const quality of [85, 72, 58, 42, 25, 10]) {
    const openGraph = await og.clone().jpeg({ quality, mozjpeg: true }).toBuffer();
    if (openGraph.length < 300_000) return { webp, openGraph };
  }
  throw new Error('Could not encode a thumbnail below 300 KB');
}

export function renderVideo(bytes: Buffer) {
  return withVideoFile(bytes, async (input, directory) => {
    const output = join(directory, '720p.mp4');
    await run('ffmpeg', [
      '-nostdin', '-v', 'error', ...videoInput, '-i', input,
      '-map', '0:V:0', '-map', '0:a:0?', '-map_metadata', '-1', '-map_chapters', '-1',
      '-vf', 'scale=1280:720:force_original_aspect_ratio=decrease:force_divisible_by=2,pad=1280:720:(ow-iw)/2:(oh-ih)/2,setsar=1',
      '-c:v', 'libx264', '-preset', 'fast', '-crf', '23', '-maxrate', '2500k', '-bufsize', '5000k',
      '-threads', '2', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', output,
    ], { timeout: 120_000 });
    return readFile(output);
  });
}
