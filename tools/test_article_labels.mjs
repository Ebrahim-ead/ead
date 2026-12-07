#!/usr/bin/env node
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

// Check deployed markup and scripts, including the generated search index, but
// not test fixtures, build tools, or server-side implementation files.
const files = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' })
  .split('\0').filter(path => path && /\.(html|js)$/.test(path))
  .filter(path => !path.startsWith('tools/') && !path.startsWith('cloudflare-admin/'));
const obsolete = [
  'নিজস্ব প্রবন্ধ',
  'প্রবন্ধ বিভাগে থাকবে কেবল Ebrahim Ead-এর নিজস্ব লেখা',
  'প্রবন্ধ বিভাগে শুধু নিজের লেখা প্রকাশ করা',
  'প্রবন্ধ বিভাগে কেবল Ebrahim Ead-এর নিজস্ব লেখা',
  'এই বিভাগে শুধু Ebrahim Ead-এর লেখা থাকবে',
  'এই বিভাগের প্রবন্ধগুলো Ebrahim Ead-এর লেখা',
  'এই বিভাগে কেবল নিজের লেখা থাকবে',
];
for (const path of files) {
  const content = readFileSync(path, 'utf8');
  for (const phrase of obsolete) {
    assert.ok(!content.includes(phrase), `${path} contains obsolete wording: ${phrase}`);
  }
}
assert.match(readFileSync('index.html', 'utf8'), /<h2>(?:নির্বাচিত )?প্রবন্ধ<\/h2>/);
assert.match(readFileSync('policy.html', 'utf8'), /অন্যের লেখা নিজের নামে উপস্থাপন করা হয় না/);
console.log(`Article labels checked in ${files.length} public files.`);
