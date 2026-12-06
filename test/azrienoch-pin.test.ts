import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// The font the page and the package ship is the release fonts/azrienoch.pin.json names,
// byte for byte, not a hand-copied build. Moving the pin without moving the files fails here.
const root = join(__dirname, '..');
const read = (path: string): Buffer => readFileSync(join(root, path));
const sha256 = (bytes: Buffer): string => createHash('sha256').update(bytes).digest('hex');
const pin = JSON.parse(read('fonts/azrienoch.pin.json').toString('utf8')) as {
  repository: string;
  tag: string;
  assets: Record<string, { sha256: string; size: number }>;
};

describe('Azrienoch release pin', () => {
  it('names the release and every asset with a size and a SHA-256', () => {
    expect(pin.repository).toBe('HereLiesAz/azrienoch');
    expect(pin.tag).toMatch(/^v\d+\.\d+\.\d+$/);
    expect(Object.keys(pin.assets).sort()).toEqual(['Azrienoch-VF.ttf', 'Azrienoch-VF.woff2']);
    for (const asset of Object.values(pin.assets)) {
      expect(asset.sha256).toMatch(/^[0-9a-f]{64}$/);
      expect(asset.size).toBeGreaterThan(0);
    }
  });

  it.each([
    ['fonts/Azrienoch-VF.woff2', 'Azrienoch-VF.woff2'],
    ['demo/fonts/Azrienoch-VF.woff2', 'Azrienoch-VF.woff2'],
    ['vendor/azrienoch/Azrienoch-VF.woff2', 'Azrienoch-VF.woff2'],
    ['vendor/azrienoch/Azrienoch-VF.ttf', 'Azrienoch-VF.ttf'],
  ])('%s is the pinned %s', (path, asset) => {
    const bytes = read(path);
    expect(bytes.length).toBe(pin.assets[asset]!.size);
    expect(sha256(bytes)).toBe(pin.assets[asset]!.sha256);
  });

  it('has a vendor manifest that repeats the pin', () => {
    const manifest = JSON.parse(read('vendor/azrienoch/manifest.json').toString('utf8'));
    expect(manifest).toEqual({ repository: pin.repository, tag: pin.tag, assets: pin.assets });
  });
});
