#!/usr/bin/env node
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import worker from '../cloudflare-admin/worker.mjs';
import { FakeD1 } from './fake_d1.mjs';

const origin = 'https://ebrahim-ead.github.io';
const password = 'PrivateSuggestion123';
const database = new FakeD1();
const env = { ADMIN_PASSWORD: password, ADMIN_ALLOWED_ORIGINS: origin, CONTENT_DB: database };
let checks = 0;
function equal(actual, expected, message) {
  assert.equal(actual, expected, message);
  checks++;
}
function ok(value, message) {
  assert.ok(value, message);
  checks++;
}
async function call(path, {
  method = 'GET', token = null, requestOrigin = origin, headers = {}, body = null,
} = {}, runtimeEnv = env) {
  const requestHeaders = new Headers(headers);
  if (requestOrigin) requestHeaders.set('Origin', requestOrigin);
  if (token !== null) requestHeaders.set('X-Ead-Admin-Token', encodeURIComponent(token));
  if (body !== null && !requestHeaders.has('Content-Type')) requestHeaders.set('Content-Type', 'application/json');
  return worker.fetch(new Request(`https://ead-content-admin.www-mdrazu55555.workers.dev${path}`, {
    method,
    headers: requestHeaders,
    ...(body === null ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) }),
  }), runtimeEnv);
}

const preflight = await call('/api/public/suggestions', {
  method: 'OPTIONS',
  headers: { 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'content-type' },
});
equal(preflight.status, 204, 'The public suggestions form preflight accepts the configured site origin');
equal(preflight.headers.get('Access-Control-Allow-Origin'), origin, 'The suggestion API permits only the configured Pages origin');
ok(preflight.headers.get('Access-Control-Allow-Methods').includes('POST'), 'Suggestion CORS advertises public POST');
ok(!preflight.headers.get('Access-Control-Allow-Methods').includes('GET'), 'Suggestion CORS never exposes a public read method');
const hostilePreflight = await call('/api/public/suggestions', {
  method: 'OPTIONS', requestOrigin: 'https://attacker.example',
  headers: { 'Access-Control-Request-Method': 'POST' },
});
equal(hostilePreflight.status, 403, 'A different site cannot submit suggestions from a browser');
const readAttempt = await call('/api/public/suggestions');
equal(readAttempt.status, 405, 'There is no public suggestions listing endpoint');
equal(readAttempt.headers.get('Allow'), 'POST', 'The public route accepts writes only');

const suggestion = {
  kind: 'problem',
  name: 'পরীক্ষার পাঠক',
  contact: 'reader.private@example.org',
  body: 'মোবাইলে সার্চ খুলতে সমস্যা হচ্ছে।',
};
equal((await call('/api/public/suggestions', {
  method: 'POST', requestOrigin: null, body: suggestion,
})).status, 403, 'Anonymous POST requires an Origin header');
equal((await call('/api/public/suggestions', {
  method: 'POST', requestOrigin: 'https://attacker.example', body: suggestion,
})).status, 403, 'The public endpoint rejects unlisted origins');
equal((await call('/api/public/suggestions', {
  method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(suggestion),
})).status, 415, 'The public form must send JSON');
equal((await call('/api/public/suggestions', {
  method: 'POST', body: { ...suggestion, kind: 'spam' },
})).status, 400, 'Suggestion kind is constrained to the public form choices');
equal((await call('/api/public/suggestions', {
  method: 'POST', body: { ...suggestion, body: 'ছোট' },
})).status, 400, 'The server enforces the minimum message length');
equal((await call('/api/public/suggestions', {
  method: 'POST', body: { ...suggestion, body: 'ক'.repeat(5001) },
})).status, 400, 'The server enforces the maximum message length');
equal((await call('/api/public/suggestions', {
  method: 'POST', body: { ...suggestion, contact: 'ab' },
})).status, 400, 'Optional contact is validated when supplied');
const oversizeRequest = await call('/api/public/suggestions', {
  method: 'POST', body: { ...suggestion, contact: 'maximum@example.org', body: 'ক'.repeat(5000) },
}, env);
equal(oversizeRequest.status, 201, 'The maximum allowed message is accepted');
equal(database.suggestions.size, 1, 'The maximum-length suggestion creates one private D1 row');

const spam = await call('/api/public/suggestions', {
  method: 'POST', body: { ...suggestion, honeypot: 'bot-filled' },
});
equal(spam.status, 202, 'A filled honeypot is quietly acknowledged');
equal(database.suggestions.size, 1, 'Honeypot traffic is never stored');

const accepted = await call('/api/public/suggestions', { method: 'POST', body: suggestion });
equal(accepted.status, 201, 'A valid improvement/problem report is accepted');
const receipt = await accepted.json();
equal(receipt.ok, true, 'The public form receives a success acknowledgement');
ok(receipt.message.includes('public সাইটে প্রকাশ হবে না'), 'The receipt explains that the message stays private');
for (const privateField of ['id', 'name', 'contact', 'body', 'suggestion']) {
  ok(!Object.hasOwn(receipt, privateField), `The public receipt does not echo private ${privateField} data`);
}
equal(database.suggestions.size, 2, 'The valid message creates exactly one additional D1 row');
const stored = [...database.suggestions.values()].find((row) => row.contact === suggestion.contact);
ok(Boolean(stored), 'The contact details remain in the private D1 record');
equal(stored.name, suggestion.name, 'The private record keeps the optional name for Admin');
equal(stored.body, suggestion.body, 'The private record keeps the full message for Admin');
equal(stored.status, 'pending', 'A new suggestion starts pending');

const anonymous = { kind: 'improvement', body: 'সাইটে বিষয়ভিত্তিক সূচি যোগ করা যেতে পারে।' };
const anonymousAccepted = await call('/api/public/suggestions', { method: 'POST', body: anonymous });
equal(anonymousAccepted.status, 201, 'Visitors can submit without providing a name or contact');
const anonymousStored = [...database.suggestions.values()].find((row) => row.body === anonymous.body);
equal(anonymousStored.name, '', 'A missing optional name is stored as an empty string');
equal(anonymousStored.contact, '', 'A missing optional contact is stored as an empty string');

const unauthenticatedList = await call('/api/feedback/suggestions', { token: null });
equal(unauthenticatedList.status, 401, 'Admin-only suggestion listings require the password');
const unauthenticatedDismissal = await call('/api/feedback/suggestions/moderate', {
  method: 'POST', token: null, body: { id: stored.id },
});
equal(unauthenticatedDismissal.status, 401, 'Dismissal requires an authenticated Admin');
const hostileDismissal = await call('/api/feedback/suggestions/moderate', {
  method: 'POST', token: password, requestOrigin: 'https://attacker.example', body: { id: stored.id },
});
equal(hostileDismissal.status, 403, 'Admin dismissal checks the allowed Origin');
const invalidDismissal = await call('/api/feedback/suggestions/moderate', {
  method: 'POST', token: password, body: { id: 'not-a-valid-id' },
});
equal(invalidDismissal.status, 400, 'Dismissal rejects malformed IDs');
const missingDismissal = await call('/api/feedback/suggestions/moderate', {
  method: 'POST', token: password, body: { id: '12345678-90ab-cdef-1234-567890abcdef' },
});
equal(missingDismissal.status, 404, 'Dismissal reports when the requested suggestion no longer exists');

const pendingListResponse = await call('/api/feedback/suggestions?status=pending', { token: password });
equal(pendingListResponse.status, 200, 'Admin can read pending suggestions');
equal(pendingListResponse.headers.get('Cache-Control'), 'no-store, private', 'The private inbox is never cached');
const pendingRows = (await pendingListResponse.json()).suggestions;
equal(pendingRows.length, 3, 'Admin sees every pending suggestion, including anonymous messages');
const adminSuggestion = pendingRows.find((row) => row.id === stored.id);
equal(adminSuggestion.name, suggestion.name, 'Admin sees the private name');
equal(adminSuggestion.contact, suggestion.contact, 'Admin sees the private contact information');
equal(adminSuggestion.body, suggestion.body, 'Admin can read the complete private message');
equal(adminSuggestion.status, 'pending', 'The Admin inbox shows the pending status');
const adminAnonymous = pendingRows.find((row) => row.id === anonymousStored.id);
equal(adminAnonymous.name, '', 'The Admin inbox supports anonymous messages');
equal(adminAnonymous.contact, '', 'The Admin inbox shows optional contact as absent');

const dismissedResponse = await call('/api/feedback/suggestions/moderate', {
  method: 'POST', token: password, body: { id: stored.id },
});
equal(dismissedResponse.status, 200, 'Admin can dismiss/archive a suggestion');
const dismissal = (await dismissedResponse.json()).suggestion;
equal(dismissal.status, 'dismissed', 'Dismissal changes the status without deleting the message');
ok(Boolean(dismissal.dismissedAt), 'Dismissal records its timestamp');
equal(database.suggestions.get(stored.id).body, suggestion.body, 'Dismissal preserves the private message for the archive');
equal((await (await call('/api/feedback/suggestions?status=pending', { token: password })).json()).suggestions.length, 2, 'Dismissed messages leave the pending queue');
const archived = await call('/api/feedback/suggestions?status=dismissed', { token: password });
equal((await archived.json()).suggestions.length, 1, 'Admin can retrieve the dismissed archive');
const repeatedDismissal = await call('/api/feedback/suggestions/moderate', {
  method: 'POST', token: password, body: { id: stored.id },
});
equal(repeatedDismissal.status, 200, 'Dismissal is safely idempotent');
equal((await repeatedDismissal.json()).suggestion.dismissedAt, dismissal.dismissedAt, 'An already dismissed message keeps its original timestamp');
equal((await (await call('/api/feedback/suggestions?status=all', { token: password })).json()).suggestions.length, 3, 'The all-status Admin inbox keeps archived messages available');
equal((await call('/api/public/suggestions')).status, 405, 'The message remains unavailable from public reads after dismissal');

const noDatabase = await call('/api/public/suggestions', { method: 'POST', body: suggestion }, { ...env, CONTENT_DB: undefined });
equal(noDatabase.status, 503, 'Public submission fails clearly when the D1 binding is missing');
const migration = readFileSync(new URL('../cloudflare-admin/migrations/0004_private_suggestions.sql', import.meta.url), 'utf8');
ok(migration.includes('CREATE TABLE IF NOT EXISTS site_suggestions'), 'Migration creates a dedicated private suggestions table');
ok(migration.includes("CHECK (status IN ('pending', 'dismissed'))"), 'The schema constrains suggestion moderation states');
ok(migration.includes('kind IN (\'improvement\', \'problem\')'), 'The schema constrains suggestion categories');
ok(migration.includes('CREATE INDEX IF NOT EXISTS site_suggestions_admin'), 'The schema indexes the Admin inbox');

console.log(`Private suggestions Worker/D1: ${checks} checks passed.`);
