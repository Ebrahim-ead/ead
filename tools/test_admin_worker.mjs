#!/usr/bin/env node
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import worker from '../cloudflare-admin/worker.mjs';

const origin = 'https://ebrahim-ead.github.io';
const password = 'a-worker-admin-password-longer-than-twenty-four-characters';
const assetRequests = [];
const env = {
  ADMIN_PASSWORD: password,
  ADMIN_ALLOWED_ORIGINS: origin,
  ASSETS: {
    async fetch(request) {
      assetRequests.push(new URL(request.url).pathname);
      return new Response('asset', { headers: { 'Content-Type': 'text/plain' } });
    },
  },
};
let checks = 0;
function ok(value, message) {
  assert.ok(value, message);
  checks++;
}
async function call(path, { method = 'GET', token = password, requestOrigin = origin, headers = {} } = {}, runtimeEnv = env) {
  const requestHeaders = new Headers({ Origin: requestOrigin, ...headers });
  if (token !== null) requestHeaders.set('X-Ead-Admin-Token', encodeURIComponent(token));
  return worker.fetch(new Request(`https://ead-content-admin.www-mdrazu55555.workers.dev${path}`, { method, headers: requestHeaders }), runtimeEnv);
}

const authorized = await call('/api/auth');
ok(authorized.status === 200, 'Worker routes authenticated requests to the auth endpoint');
ok(authorized.headers.get('Access-Control-Allow-Origin') === origin, 'Worker API returns the allowed GitHub Pages origin');
ok((await authorized.json()).repository === 'Ebrahim-ead/ead', 'Worker auth endpoint returns the expected repository');

const rejectedPassword = await call('/api/auth', { token: 'incorrect-password' });
ok(rejectedPassword.status === 401, 'Worker rejects an incorrect password');

const rejectedOrigin = await call('/api/auth', { requestOrigin: 'https://attacker.example' });
ok(rejectedOrigin.status === 403, 'Worker rejects an unlisted Origin');
ok(!rejectedOrigin.headers.has('Access-Control-Allow-Origin'), 'Worker does not grant CORS to an unlisted Origin');

const preflight = await call('/api/content/submit', {
  method: 'OPTIONS',
  token: null,
  headers: {
    'Access-Control-Request-Method': 'POST',
    'Access-Control-Request-Headers': 'content-type, x-ead-admin-token',
  },
});
ok(preflight.status === 204, 'Worker handles CORS preflight without requiring a password');
ok(preflight.headers.get('Access-Control-Allow-Methods').includes('POST'), 'Worker preflight advertises the submit method');

const missingSecret = await call('/api/auth', {}, { ...env, ADMIN_PASSWORD: '' });
ok(missingSecret.status === 503, 'Worker API fails closed when the password secret is missing');

const assetResponse = await worker.fetch(new Request('https://ead-content-admin.www-mdrazu55555.workers.dev/admin/'), env);
ok(assetResponse.status === 200, 'Worker forwards non-API requests to static assets');
ok(assetRequests.includes('/admin/'), 'Worker preserves the requested asset path');
const rootResponse = await worker.fetch(new Request('https://ead-content-admin.www-mdrazu55555.workers.dev/'), env);
ok(rootResponse.status === 302 && new URL(rootResponse.headers.get('Location')).pathname === '/admin/', 'Worker root redirects to the hosted admin UI');

const config = readFileSync(new URL('../wrangler.toml', import.meta.url), 'utf8');
ok(config.includes('main = "./cloudflare-admin/worker.mjs"'), 'Root Wrangler config uses the Worker entrypoint');
ok(config.includes('directory = "./cloudflare-admin/public"'), 'Root Wrangler config serves the admin UI assets');
ok(config.includes('ADMIN_ALLOWED_ORIGINS = "https://ebrahim-ead.github.io"'), 'Root Wrangler config allows the GitHub Pages origin');
ok(config.includes('[previews.vars]'), 'Wrangler preview variables are declared explicitly');
ok(config.includes('ADMIN_ALLOWED_ORIGINS = "https://preview.ead.invalid"'), 'Worker previews use a non-production origin');

console.log(`Admin Worker: ${checks} checks passed.`);
