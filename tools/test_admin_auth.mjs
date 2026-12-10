#!/usr/bin/env node
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { verifyAdminPasswordRequest, isAllowedAdminOrigin, assertAllowedAdminOrigin, ADMIN_PASSWORD_MIN_LENGTH, ADMIN_PASSWORD_MAX_LENGTH } from '../cloudflare-admin/functions/_shared/admin-auth.mjs';
import { onRequest } from '../cloudflare-admin/functions/_middleware.js';

const password = 'Auth-Test-1234567890';
const api = 'https://ead-content-admin.www-mdrazu55555.workers.dev';
const siteOrigin = 'https://ebrahim-ead.github.io';
const env = {
  ADMIN_PASSWORD: password,
  ADMIN_ALLOWED_ORIGINS: siteOrigin,
};
const request = (token = password, origin = siteOrigin, pathname = '/api/auth', method = 'GET', extra = {}) => {
  const headers = new Headers({ Origin: origin, ...extra });
  if (token !== null) headers.set('X-Ead-Admin-Token', encodeURIComponent(token));
  return new Request(`${api}${pathname}`, { method, headers });
};

let checks = 0;
function ok(value, message) {
  assert.ok(value, message);
  checks++;
}
async function rejects(fn, predicate, message) {
  await assert.rejects(fn, predicate, message);
  checks++;
}

const identity = await verifyAdminPasswordRequest(request(), env);
ok(identity.email === 'অ্যাডমিন', 'A correct 20-character password is verified server-side');
ok(ADMIN_PASSWORD_MIN_LENGTH === 10 && ADMIN_PASSWORD_MAX_LENGTH === 20, 'The server enforces the agreed 10–20 character range');
const minimumPassword = 'R8!xq-4Vn2';
ok((await verifyAdminPasswordRequest(request(minimumPassword), { ...env, ADMIN_PASSWORD: minimumPassword })).email === 'অ্যাডমিন', 'A 10-character password is accepted at the minimum boundary');
const unicodePassword = 'বাংলা-নিরাপদ-12';
const unicodeRequest = new Request(`${api}/api/auth`, {
  headers: { Origin: siteOrigin, 'X-Ead-Admin-Token': encodeURIComponent(unicodePassword) },
});
ok((await verifyAdminPasswordRequest(unicodeRequest, { ...env, ADMIN_PASSWORD: unicodePassword })).email === 'অ্যাডমিন', 'URL-encoded Bengali passwords within the length limit authenticate correctly');
ok(isAllowedAdminOrigin(request(), env), 'The configured GitHub Pages origin is allowed');
const wranglerConfig = readFileSync(new URL('../wrangler.toml', import.meta.url), 'utf8');
ok(wranglerConfig.includes('ADMIN_ALLOWED_ORIGINS = "https://ebrahim-ead.github.io"'), 'The Worker Wrangler config allows the GitHub Pages admin origin');
ok(!isAllowedAdminOrigin(request(password, 'https://attacker.example'), env), 'An unlisted cross-origin site is rejected');
ok(isAllowedAdminOrigin(request(password, api), env), 'Same-origin Worker UI requests do not need a CORS allowlist entry');
assertAllowedAdminOrigin(request(), env);
checks++;
await rejects(
  () => verifyAdminPasswordRequest(request('wrong-password'), env),
  (error) => error.status === 401,
  'A wrong password returns 401',
);
await rejects(
  () => verifyAdminPasswordRequest(request(null), env),
  (error) => error.status === 401,
  'A missing password returns 401',
);
await rejects(
  () => verifyAdminPasswordRequest(request(password), { ...env, ADMIN_PASSWORD: '' }),
  (error) => error.status === 503,
  'A missing server-side secret fails closed',
);
await rejects(
  () => verifyAdminPasswordRequest(request('short'), { ...env, ADMIN_PASSWORD: 'short' }),
  (error) => error.status === 503,
  'A short configured secret fails closed',
);
await rejects(
  () => verifyAdminPasswordRequest(request(password), { ...env, ADMIN_PASSWORD: 'ABCDEFGHIJKLMNOPQRSTU' }),
  (error) => error.status === 503,
  'A 21-character configured secret fails closed',
);
await rejects(
  () => verifyAdminPasswordRequest(request('short'), env),
  (error) => error.status === 401,
  'A supplied password below 10 characters is rejected',
);
await rejects(
  () => verifyAdminPasswordRequest(request('ABCDEFGHIJKLMNOPQRSTU'), env),
  (error) => error.status === 401,
  'A supplied password above 20 characters is rejected',
);
await rejects(
  async () => assertAllowedAdminOrigin(request(password, 'https://attacker.example'), env),
  (error) => error.status === 403,
  'The origin assertion rejects unlisted sites',
);

const callMiddleware = async (req, runtimeEnv = env) => {
  const context = {
    request: req,
    env: runtimeEnv,
    data: {},
    next: async () => new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }),
  };
  const response = await onRequest(context);
  return { response, context };
};
const successful = await callMiddleware(request());
ok(successful.response.status === 200, 'An authenticated request reaches its API handler');
ok(successful.context.data.adminIdentity?.email === 'অ্যাডমিন', 'Middleware exposes only the verified admin identity');
ok(successful.response.headers.get('Access-Control-Allow-Origin') === siteOrigin, 'Allowed API responses include an exact CORS origin');
const rejected = await callMiddleware(request('wrong-password'));
ok(rejected.response.status === 401, 'The middleware rejects a wrong password before the route runs');
ok(rejected.response.headers.get('Access-Control-Allow-Origin') === siteOrigin, 'Allowed clients can read authentication errors');

// One shared limiter budget protects every privileged API route, before authentication.
const keys = [];
let allow = true;
const limitedEnv = { ...env, ADMIN_RATE_LIMITER: { limit: async ({ key }) => { keys.push(key); return { success: allow }; } } };
const ip = { 'CF-Connecting-IP': '192.0.2.25' };
let limited = await callMiddleware(request(password, siteOrigin, '/api/content/records', 'GET', ip), limitedEnv);
ok(limited.response.status === 200, 'A normal request under the budget continues to work');
ok(keys.at(-1) === 'admin:192.0.2.25', 'Limiter is keyed only by client IP, not password or path');
allow = false;
for (const path of ['/api/auth', '/api/content/records', '/api/feedback/questions']) {
  limited = await callMiddleware(request('wrong-password', siteOrigin, path, 'GET', ip), limitedEnv);
  ok(limited.response.status === 429, `${path} is throttled before password checks`);
  ok(limited.response.headers.get('Retry-After') === '60', 'The client receives a retry interval');
  ok(limited.response.headers.get('Access-Control-Allow-Origin') === siteOrigin, 'Rate-limit errors preserve the allowed CORS origin');
}
const beforePublic = keys.length;
limited = await callMiddleware(request(null, siteOrigin, '/api/public/maintenance', 'GET', ip), limitedEnv);
ok(limited.response.status === 200 && keys.length === beforePublic, 'Public maintenance polling is not throttled by the admin budget');
limited = await callMiddleware(request(password, siteOrigin, '/api/auth', 'GET'), limitedEnv);
ok(limited.response.status === 200, 'Missing Cloudflare IP does not lock out the owner');
const brokenLimiter = { ...env, ADMIN_RATE_LIMITER: { limit: async () => { throw new Error('unavailable'); } } };
limited = await callMiddleware(request(password, siteOrigin, '/api/auth', 'GET', ip), brokenLimiter);
ok(limited.response.status === 200, 'Binding errors fail open but retain normal authentication');
limited = await callMiddleware(request('wrong-password', siteOrigin, '/api/auth', 'GET', ip), brokenLimiter);
ok(limited.response.status === 401, 'Limiter errors never bypass password verification');
ok(wranglerConfig.includes('name = "ADMIN_RATE_LIMITER"') && wranglerConfig.includes('limit = 120') && wranglerConfig.includes('period = 60'), 'Production configuration declares the approximate admin limiter');

const preflight = await callMiddleware(new Request(`${api}/api/content/submit`, {
  method: 'OPTIONS',
  headers: {
    Origin: siteOrigin,
    'Access-Control-Request-Method': 'POST',
    'Access-Control-Request-Headers': 'content-type, x-ead-admin-token',
  },
}));
ok(preflight.response.status === 204, 'Valid cross-origin preflight is answered without requiring a password');
ok(preflight.response.headers.get('Access-Control-Allow-Methods').includes('POST'), 'Preflight allows only the admin API methods');
ok(preflight.response.headers.get('Access-Control-Allow-Headers').includes('X-Ead-Admin-Token'), 'Preflight allows the password header');
const badOrigin = await callMiddleware(request(password, 'https://attacker.example'));
ok(badOrigin.response.status === 403, 'The middleware rejects unlisted browser origins');
ok(!badOrigin.response.headers.has('Access-Control-Allow-Origin'), 'Untrusted origins never receive CORS permission');
const badHeader = await callMiddleware(new Request(`${api}/api/auth`, {
  method: 'OPTIONS',
  headers: {
    Origin: siteOrigin,
    'Access-Control-Request-Method': 'GET',
    'Access-Control-Request-Headers': 'x-untrusted-header',
  },
}));
ok(badHeader.response.status === 403, 'Unknown preflight headers are rejected');

console.log(`Admin auth/CORS: ${checks} checks passed.`);
