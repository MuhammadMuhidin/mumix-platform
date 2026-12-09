import { Readable } from 'node:stream';
import {
  CreateBucketCommand, DeleteObjectsCommand, GetObjectCommand, HeadBucketCommand, HeadObjectCommand, PutObjectCommand, S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { ApiError } from '@/shared/http';

const uploadTtl = 15 * 60;

interface StorageConfig {
  MINIO_ENDPOINT: string;
  MINIO_ACCESS_KEY: string;
  MINIO_SECRET_KEY: string;
  MINIO_BUCKET: string;
}

interface PresignedUpload {
  url: string;
  expiresInSeconds: number;
  headers: { 'content-type': string; 'content-length': string };
}

export interface ObjectStore {
  presignDownload(key: string): Promise<{ url: string }>;
  presign(key: string, contentType: string, size: number): Promise<PresignedUpload>;
  readUpload(key: string, contentType: string, size: number): Promise<Buffer>;
  readOriginal(key: string, contentType: string, size: number): Promise<Buffer>;
  put(key: string, bytes: Buffer, contentType: string): Promise<void>;
  remove(keys: string[]): Promise<void>;
}

function hasStatus(error: unknown, status: number) {
  return error instanceof Error && '$metadata' in error
    && typeof error.$metadata === 'object' && error.$metadata !== null
    && 'httpStatusCode' in error.$metadata && error.$metadata.httpStatusCode === status;
}

export function createObjectStore(config: StorageConfig) {
  const bucket = config.MINIO_BUCKET;
  const s3 = new S3Client({
    endpoint: config.MINIO_ENDPOINT,
    forcePathStyle: true,
    credentials: { accessKeyId: config.MINIO_ACCESS_KEY, secretAccessKey: config.MINIO_SECRET_KEY },
    region: 'us-east-1',
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
    maxAttempts: 1,
  });

  function checkBucket() {
    return s3.send(new HeadBucketCommand({ Bucket: bucket }), { abortSignal: AbortSignal.timeout(2000) });
  }

  async function read(key: string, contentType: string, size: number) {
    const abortSignal = AbortSignal.timeout(15_000);
    const object = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: key }), { abortSignal });
    const body = object.Body;
    if (!(body instanceof Readable)) throw new Error('Expected a Node.js MinIO response stream');

    const abort = () => body.destroy(abortSignal.reason instanceof Error ? abortSignal.reason : undefined);
    abortSignal.addEventListener('abort', abort, { once: true });
    try {
      if (object.ContentLength !== size || object.ContentType !== contentType) {
        throw new ApiError(422, 'UPLOAD_MISMATCH', 'Uploaded media does not match its reserved size and type');
      }
      const bytes = Buffer.allocUnsafe(size);
      let offset = 0;
      if (abortSignal.aborted) abort();
      for await (const chunk of body as AsyncIterable<Buffer>) {
        if (offset + chunk.length > size) throw new ApiError(422, 'UPLOAD_MISMATCH', 'Upload size differs from its reservation');
        offset += chunk.copy(bytes, offset);
      }
      if (offset !== size) throw new ApiError(422, 'UPLOAD_MISMATCH', 'Upload size differs from its reservation');
      return bytes;
    } finally {
      abortSignal.removeEventListener('abort', abort);
      body.destroy();
    }
  }

  return {
    checkBucket,
    async ensureBucket() {
      try {
        await checkBucket();
      } catch (error) {
        if (!hasStatus(error, 404)) throw error;
        try {
          await s3.send(new CreateBucketCommand({ Bucket: bucket }), { abortSignal: AbortSignal.timeout(5000) });
        } catch (createError) {
          if (!hasStatus(createError, 409)) throw createError;
          await checkBucket();
        }
      }
    },
    async presign(key, contentType, size) {
      const url = await getSignedUrl(s3, new PutObjectCommand({
        Bucket: bucket, Key: key, ContentType: contentType, ContentLength: size,
      }), { expiresIn: uploadTtl, signableHeaders: new Set(['content-type', 'content-length']) });
      return {
        url, expiresInSeconds: uploadTtl,
        headers: { 'content-type': contentType, 'content-length': String(size) },
      };
    },
    async presignDownload(key: string) {
      const url = await getSignedUrl(s3, new GetObjectCommand({ Bucket: bucket, Key: key }), { expiresIn: 60 });
      return { url };
    },
    async readUpload(key, contentType, size) {
      try {
        return await read(key, contentType, size);
      } catch (error) {
        if (hasStatus(error, 404)) throw new ApiError(409, 'UPLOAD_MISSING', 'Complete the upload before confirming');
        if (error instanceof ApiError) throw error;
        throw new ApiError(503, 'STORAGE_UNAVAILABLE', 'Media storage is unavailable');
      }
    },
    readOriginal: read,
    async put(key, bytes, contentType) {
      await s3.send(new PutObjectCommand({
        Bucket: bucket, Key: key, Body: bytes, ContentType: contentType, ContentLength: bytes.length,
      }), { abortSignal: AbortSignal.timeout(15_000) });
    },
    async musicExists(key: string) {
      try {
        const object = await s3.send(new HeadObjectCommand({ Bucket: bucket, Key: key }), {
          abortSignal: AbortSignal.timeout(5_000),
        });
        if (object.ContentType !== 'audio/mpeg' || !object.ContentLength || object.ContentLength > 5 * 1024 * 1024) {
          throw new Error('Stored music object is invalid');
        }
        return true;
      } catch (error) {
        if (hasStatus(error, 404)) return false;
        throw new ApiError(503, 'STORAGE_UNAVAILABLE', 'Music storage is unavailable');
      }
    },
    async putOnce(key: string, bytes: Buffer, contentType: string) {
      try {
        await s3.send(new PutObjectCommand({
          Bucket: bucket, Key: key, Body: bytes, ContentType: contentType, ContentLength: bytes.length,
          IfNoneMatch: '*',
        }), { abortSignal: AbortSignal.timeout(8_000) });
      } catch (error) {
        // A retry of the reserved upload can find the immutable object already stored.
        if (!hasStatus(error, 412)) throw error;
      }
    },
    async remove(keys) {
      const result = await s3.send(new DeleteObjectsCommand({
        Bucket: bucket, Delete: { Objects: keys.map((Key) => ({ Key })), Quiet: true },
      }), { abortSignal: AbortSignal.timeout(10_000) });
      if (result.Errors?.length) throw new Error('MinIO failed to delete one or more media objects');
    },
    close: () => s3.destroy(),
  } satisfies ObjectStore & {
    musicExists(key: string): Promise<boolean>;
    putOnce(key: string, bytes: Buffer, contentType: string): Promise<void>;
    checkBucket(): Promise<unknown>;
    ensureBucket(): Promise<void>;
    close(): void;
  };
}
