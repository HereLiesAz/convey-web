// Vendors the Azrienoch release pinned in fonts/azrienoch.pin.json into vendor/azrienoch.
//
// Run by .github/workflows/vendor-azrienoch.yml (HereLiesAz/workflows' pinned-asset-vendor.yml)
// when vendor/azrienoch/manifest.json is absent, and by hand the same way:
//
//   node scripts/vendor-azrienoch.mjs
//
// Every asset must match the pin's size and SHA-256 or nothing is written. The manifest is written
// last, so a half-vendored directory is never mistaken for a finished one. To move to a newer
// release: change the pin (tag, size, SHA-256 from the release's asset digests), delete
// vendor/azrienoch, and copy the new files over the ones the page and tests use (fonts/ and
// demo/fonts/); test/azrienoch-pin.test.ts fails until they agree.
//
// AZRIENOCH_RELEASE_BASE replaces https://github.com/<repository>/releases/download, for a local
// mirror when testing this script.
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pin = JSON.parse(await readFile(join(root, 'fonts', 'azrienoch.pin.json'), 'utf8'));
const base = (process.env.AZRIENOCH_RELEASE_BASE ?? `https://github.com/${pin.repository}/releases/download`).replace(/\/$/, '');
const out = join(root, 'vendor', 'azrienoch');

const fetched = {};
for (const [name, want] of Object.entries(pin.assets)) {
  const url = `${base}/${pin.tag}/${name}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  const bytes = Buffer.from(await res.arrayBuffer());
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  if (bytes.length !== want.size) throw new Error(`${name}: ${bytes.length} bytes, pin says ${want.size}`);
  if (sha256 !== want.sha256) throw new Error(`${name}: SHA-256 ${sha256}, pin says ${want.sha256}`);
  fetched[name] = bytes;
}

await mkdir(out, { recursive: true });
for (const [name, bytes] of Object.entries(fetched)) await writeFile(join(out, name), bytes);
await writeFile(
  join(out, 'manifest.json'),
  `${JSON.stringify({ repository: pin.repository, tag: pin.tag, assets: pin.assets }, null, 2)}\n`,
);
console.log(`Vendored ${pin.repository} ${pin.tag}: ${Object.keys(fetched).join(', ')}`);
