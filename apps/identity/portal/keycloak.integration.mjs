import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { request } from 'node:https';
import { setTimeout } from 'node:timers/promises';
import { test } from 'node:test';
import * as oidc from 'openid-client';
import { chromium } from 'playwright';
import { totp } from './test-totp.mjs';

const origin = 'https://auth.mumix.biz.id';
const host = new URL(origin).hostname;
const issuer = origin + '/realms/mumix-admin';
const clients = ['booking', 'order', 'cash', 'wedding'];
const tlsPort = Number(process.env.IDENTITY_TEST_PORT);
const passwordFile = process.env.IDENTITY_TEST_OPERATOR_PASSWORD_FILE;
const username = process.env.IDENTITY_TEST_OPERATOR;
const caFile = process.env.IDENTITY_TEST_CA;

test('Keycloak imports MFA, enrolls TOTP and issues scoped MFA claims across products', { timeout: 150_000 }, async t => {
  assert.equal(process.env.IDENTITY_TEST_ONLY, 'disposable');
  assert(Number.isInteger(tlsPort) && tlsPort > 1024 && tlsPort <= 65535);
  assert(username && passwordFile && caFile && process.env.IDENTITY_TEST_CHROMIUM);
  const ca = readFileSync(caFile);
  const localFetch = (input, options = {}) => {
    const url = new URL(input);
    assert.equal(url.origin, origin);
    return new Promise((resolve, reject) => {
      const req = request({
        hostname: '127.0.0.1', port: tlsPort, servername: host, ca,
        path: url.pathname + url.search, method: options.method,
        headers: { ...Object.fromEntries(new Headers(options.headers)), Host: host },
        signal: options.signal,
      }, res => {
        const chunks = [];
        res.on('data', chunk => chunks.push(chunk));
        res.on('end', () => resolve(new Response(
          res.statusCode === 204 ? null : Buffer.concat(chunks),
          { status: res.statusCode, headers: res.headers },
        )));
        res.on('error', reject);
      });
      req.setTimeout(10_000, () => req.destroy(new Error('Keycloak request timed out')));
      req.on('error', reject);
      req.end(options.body?.toString());
    });
  };
  const bootstrap = await localFetch(origin + '/realms/master/protocol/openid-connect/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'password', client_id: 'admin-cli', username,
      password: readFileSync(passwordFile, 'utf8').trim(),
    }),
  });
  assert.equal(bootstrap.status, 200);
  const { access_token: operatorToken } = await bootstrap.json();
  async function admin(path, method = 'GET', body) {
    const response = await localFetch(origin + '/admin/realms/mumix-admin' + path, {
      method, headers: { Authorization: 'Bearer ' + operatorToken, 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    assert(response.ok, `${method} ${path.split('?')[0]} returned ${response.status}`);
    return response;
  }

  const executions = await (await admin('/authentication/flows/mumix-admin-browser/executions')).json();
  for (const id of ['auth-cookie', 'auth-username-password-form', 'auth-otp-form', 'auth-recovery-authn-code-form']) {
    assert(executions.some(e => e.providerId === id), 'Missing imported authenticator ' + id);
  }
  const enrolledUser = 'identity-test-' + randomUUID();
  const password = randomBytes(24).toString('hex');
  const createUser = await admin('/users', 'POST', {
    username: enrolledUser, enabled: true, firstName: 'Test', lastName: 'Operator',
    email: enrolledUser + '@example.invalid',
    credentials: [{ type: 'password', value: password, temporary: false }],
  });
  const userId = new URL(createUser.headers.get('location')).pathname.split('/').at(-1);
  const roles = await (await admin('/roles')).json();
  await admin('/users/' + userId + '/role-mappings/realm', 'POST',
    roles.filter(role => clients.some(product => role.name === product + '-admin')));

  const browser = await chromium.launch({
    executablePath: process.env.IDENTITY_TEST_CHROMIUM,
    args: ['--no-proxy-server', `--host-resolver-rules=MAP ${host}:443 127.0.0.1:${tlsPort}, MAP * ~NOTFOUND`],
  });
  t.after(() => browser.close());
  const configurations = new Map();
  for (const product of clients) {
    const clientId = 'mumix-' + product;
    const [client] = await (await admin('/clients?clientId=' + clientId)).json();
    assert.equal(client.directAccessGrantsEnabled, false);
    assert.equal(client.implicitFlowEnabled, false);
    assert.equal(client.serviceAccountsEnabled, false);
    const secret = randomBytes(32).toString('hex');
    const attributes = { ...client.attributes };
    delete attributes['backchannel.logout.url'];
    await admin('/clients/' + client.id, 'PUT', { ...client, enabled: true, secret, attributes });
    configurations.set(product, await oidc.discovery(new URL(issuer), clientId,
      { client_secret: secret, id_token_signed_response_alg: 'RS256' },
      oidc.ClientSecretBasic(secret),
      { timeout: 5, execute: [oidc.enableNonRepudiationChecks], [oidc.customFetch]: localFetch }));
  }

  async function pageFor(context) {
    const page = await context.newPage();
    for (const product of clients) {
      await page.route('https://' + product + '.mumix.biz.id/api/admin/sso/callback?**',
        route => route.fulfill({ status: 200, body: 'Disposable test callback' }));
    }
    return page;
  }

  async function authorize(page, product, fresh = false) {
    const config = configurations.get(product);
    const callback = 'https://' + product + '.mumix.biz.id/api/admin/sso/callback';
    const verifier = oidc.randomPKCECodeVerifier();
    const state = oidc.randomState();
    const nonce = oidc.randomNonce();
    const response = page.waitForResponse(res => {
      const location = res.headers().location;
      if (!location || res.status() < 300 || res.status() >= 400) return false;
      const redirect = new URL(location, origin);
      return redirect.origin + redirect.pathname === callback;
    });
    // The authorization endpoint can redirect without rendering on an existing SSO session.
    // Retain that TLS response in memory even if Chromium blocks the synthetic destination.
    response.catch(() => {});
    const authorization = oidc.buildAuthorizationUrl(config, {
      redirect_uri: callback, scope: 'openid', state, nonce,
      code_challenge: await oidc.calculatePKCECodeChallenge(verifier), code_challenge_method: 'S256',
      ...(fresh ? { prompt: 'login' } : {}),
    });
    try {
      await page.goto(authorization.href);
    } catch {
      await response.catch(() => { throw new Error('Keycloak authorization navigation failed'); });
    }
    return async () => {
      const redirect = new URL((await response).headers().location);
      const tokens = await oidc.authorizationCodeGrant(config, redirect, {
        pkceCodeVerifier: verifier, expectedState: state, expectedNonce: nonce, idTokenExpected: true,
      });
      return tokens.claims();
    };
  }

  async function submitPassword(page) {
    await page.locator('#password').waitFor();
    if (await page.locator('#username').isEditable({ timeout: 1000 }).catch(() => false)) {
      await page.locator('#username').fill(enrolledUser);
    }
    await page.locator('#password').fill(password);
    await page.locator('#kc-login').click();
  }
  const context = await browser.newContext();
  const page = await pageFor(context);
  const enrollmentClaims = await authorize(page, 'booking');
  await submitPassword(page);
  await page.locator('#mode-manual').click();
  const seed = await page.locator('#kc-totp-secret-key').textContent();
  assert(seed, 'Missing TOTP enrollment secret');
  const enrollmentStep = Math.floor(Date.now() / 30_000);
  await page.locator('input[name=totp]').fill(totp(seed, enrollmentStep));
  await page.locator('input[name=userLabel]').fill('Disposable verification');
  await page.locator('#saveTOTPBtn').click();

  const recoveryCode = await page.locator('#kc-recovery-codes-list li').first().textContent();
  assert(recoveryCode?.trim(), 'Missing recovery codes');
  await page.locator('#kcRecoveryCodesConfirmationCheck').check();
  await page.locator('#saveRecoveryAuthnCodesBtn').click();
  const initial = await enrollmentClaims();
  assert.equal(initial.sub, userId);
  assert.deepEqual(initial.mumix_roles, ['booking-admin']);
  assert(!initial.amr?.includes('otp'), 'Enrollment was counted as a separate OTP execution');

  const fresh = await authorize(page, 'booking', true);
  await submitPassword(page);
  const otp = page.locator('input[name=otp]');
  await otp.fill('invalid');
  await page.locator('#kc-login').click();
  await otp.waitFor();
  assert.equal(new URL(page.url()).origin, origin);
  const nextStep = (enrollmentStep + 1) * 30_000;
  await setTimeout(Math.max(0, nextStep - Date.now() + 500));
  const code = totp(seed, Math.floor(Date.now() / 30_000));
  await otp.fill(code);
  await page.locator('#kc-login').click();
  const verified = await fresh();
  assert(verified.amr?.includes('pwd') && verified.amr?.includes('otp'), 'Missing MFA assurance');
  assert.equal(verified.sub, userId);

  for (const product of clients.slice(1)) {
    const finish = await authorize(page, product);
    const claims = await finish();
    assert.equal(claims.sub, userId);
    assert.equal(claims.sid, verified.sid);
    assert.deepEqual(claims.mumix_roles, [product + '-admin']);
    assert(claims.amr?.includes('pwd') && claims.amr?.includes('otp'));
  }
  await authorize(page, 'booking', true);
  await submitPassword(page);
  await page.locator('#otp').fill(code);
  await page.locator('#kc-login').click();
  await page.locator('#otp').waitFor({ timeout: 5_000 });
  assert.equal(new URL(page.url()).origin, origin);

  async function submitRecovery(page) {
    await page.locator('#try-another-way').click();
    await page.getByRole('button', { name: /recovery authentication code/i }).click();
    await page.locator('input[name=recoveryCodeInput]').fill(recoveryCode.trim());
    await page.locator('#kc-recovery-code-login-form button[type=submit], #kc-recovery-code-login-form input[type=submit]').click();
  }
  const recovered = await authorize(page, 'booking', true);
  await submitPassword(page);
  await submitRecovery(page);
  const recoveredClaims = await recovered();
  assert(recoveredClaims.amr?.includes('pwd') && recoveredClaims.amr?.includes('recovery_code'));
  const recoveryRetry = await browser.newContext();
  const retryPage = await pageFor(recoveryRetry);
  await authorize(retryPage, 'booking', true);
  await submitPassword(retryPage);
  await submitRecovery(retryPage);
  await retryPage.locator('input[name=recoveryCodeInput]').waitFor({ timeout: 5_000 });
  assert.equal(new URL(retryPage.url()).origin, origin);
  await recoveryRetry.close();
  await context.close();
});
