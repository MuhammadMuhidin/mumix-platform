'use strict';
// Keep the existing independent domain builds and listeners under one supervised container.
const { spawn } = require('node:child_process');
const {
  ORDER_DATABASE_URL, INVITATION_DATABASE_URL, MEDIA_DATABASE_URL, REDIS_URL, MEDIA_REDIS_URL,
  MEDIA_DELIVERY_TOKEN, INVITATION_TRUST_PROXY, ORDER_SERVICE_URL, MINIO_ENDPOINT, MINIO_BUCKET,
  MINIO_ACCESS_KEY, MINIO_SECRET_KEY, ...shared
} = process.env;
if (!ORDER_DATABASE_URL || !INVITATION_DATABASE_URL || !MEDIA_DATABASE_URL || !MEDIA_REDIS_URL ||
    !MINIO_ENDPOINT || !MINIO_BUCKET || !MINIO_ACCESS_KEY || !MINIO_SECRET_KEY) {
  throw new Error('Missing backend domain configuration');
}
const children = [
  spawn(process.execPath, ['/app/orders/dist/server.js'], { cwd: '/app/orders', env: { ...shared, PORT: '4002', DATABASE_URL: ORDER_DATABASE_URL }, stdio: 'inherit' }),
  spawn(process.execPath, ['/app/invitations/dist/server.js'], { cwd: '/app/invitations', env: { ...shared, PORT: '4003', MEDIA_SERVICE_URL: 'http://127.0.0.1:4004', DATABASE_URL: INVITATION_DATABASE_URL, ...(REDIS_URL ? { REDIS_URL } : {}), ...(MEDIA_DELIVERY_TOKEN ? { MEDIA_DELIVERY_TOKEN } : {}), ...(INVITATION_TRUST_PROXY ? { INVITATION_TRUST_PROXY } : {}), ...(ORDER_SERVICE_URL ? { ORDER_SERVICE_URL } : {}) }, stdio: 'inherit' }),
  spawn(process.execPath, ['/app/media/dist/server.js'], {
    cwd: '/app/media', stdio: 'inherit',
    env: { ...shared, PORT: '4004', DATABASE_URL: MEDIA_DATABASE_URL, REDIS_URL: MEDIA_REDIS_URL,
      MINIO_ENDPOINT, MINIO_BUCKET, MINIO_ACCESS_KEY, MINIO_SECRET_KEY,
      ORDER_SERVICE_URL: 'http://127.0.0.1:4002', INVITATION_SERVICE_URL: 'http://127.0.0.1:4003',
      ...(MEDIA_DELIVERY_TOKEN ? { MEDIA_DELIVERY_TOKEN } : {}) },
  }),
];
let stopping = false;
let failed = false;
function stop(error = false) {
  failed ||= error;
  if (stopping) return;
  stopping = true;
  for (const child of children) if (child.exitCode === null && child.signalCode === null) child.kill('SIGTERM');
  setTimeout(() => {
    for (const child of children) if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
  }, 25000).unref();
}
let remaining = children.length;
for (const child of children) {
  child.once('error', () => stop(true));
  child.once('close', (code) => {
    if (!stopping || code !== 0) stop(true);
    if (--remaining === 0) process.exitCode = failed ? 1 : 0;
  });
}
process.once('SIGTERM', () => stop());
process.once('SIGINT', () => stop());
