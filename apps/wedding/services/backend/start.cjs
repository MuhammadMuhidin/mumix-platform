'use strict';

const http = require('node:http');
const path = require('node:path');
const { createAuthRuntime } = require('./auth/dist/runtime');
const { createOrderRuntime } = require('./orders/dist/runtime');
const { createInvitationRuntime } = require('./invitations/dist/runtime');
const { createMediaApiRuntime } = require('./media/dist/runtime');
const next = require('./web/node_modules/next');
const { config } = require('./web/.next/required-server-files.json');

const domains = [];
let server;
let web;
let closing;
function shutdown() {
  closing ??= (async () => {
    if (server?.listening) await new Promise(resolve => server.close(resolve));
    await web?.close();
    await Promise.all(domains.map(({ app }) => app.close()));
  })();
  return closing;
}

async function start() {
  for (const [factory, database, port] of [
    [createAuthRuntime, 'AUTH_DATABASE_URL', 4001],
    [createOrderRuntime, 'ORDER_DATABASE_URL', 4002],
    [createInvitationRuntime, 'INVITATION_DATABASE_URL', 4003],
    [createMediaApiRuntime, 'MEDIA_DATABASE_URL', 4004],
  ]) {
    const domain = factory({
      ...process.env, PORT: String(port), DATABASE_URL: process.env[database],
      REDIS_URL: process.env.MEDIA_REDIS_URL,
      // The BFF now reaches the guest API exclusively over IPv4 loopback.
      INVITATION_TRUST_PROXY: process.env.INVITATION_TRUST_PROXY ? '127.0.0.1' : undefined,
    });
    domains.push(domain);
    await domain.prepare?.();
    await domain.app.listen({ host: '127.0.0.1', port });
  }

  const catalog = await fetch('http://127.0.0.1:4003/themes/catalog', {
    signal: AbortSignal.timeout(5000),
  });
  if (!catalog.ok || !(await catalog.json()).success) {
    throw new Error('Wedding catalog unavailable');
  }

  const port = Number(process.env.PORT ?? 3000);
  const dir = path.join(__dirname, 'web');
  process.env.__NEXT_PRIVATE_STANDALONE_CONFIG = JSON.stringify(config);
  web = next({ dir, dev: false, hostname: '0.0.0.0', port, conf: config });
  await web.prepare();
  server = http.createServer(web.getRequestHandler());
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '0.0.0.0', resolve);
  });
}

const started = start();
function stop() {
  started.catch(() => {}).then(shutdown).catch(() => { process.exitCode = 1; });
}
process.once('SIGINT', stop);
process.once('SIGTERM', stop);
started.catch(error => {
  console.error('Wedding startup failed', error.name, error.code ?? '');
  process.exitCode = 1;
  stop();
});
