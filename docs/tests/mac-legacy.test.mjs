import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setImmediate } from 'node:timers/promises';
import { buildPublishedCatalog, RELEASES_URL } from '../lib/catalog.mjs';

const base = 'https://pystoyplayer.github.io/subvost-vpn/';
const catalog = JSON.parse(readFileSync(new URL('../catalog.json', import.meta.url), 'utf8'));

// Run the real entry point at a result link with the published snapshot.
async function open(t, hash) {
  const nodes = new Map();
  const document = {
    querySelectorAll: () => [],
    querySelector: () => null,
    getElementById(id) {
      if (!nodes.has(id)) nodes.set(id, { removeAttribute(key) { delete this[key]; } });
      return nodes.get(id);
    }
  };
  const globals = {
    document, location: new URL(hash, base), window: { addEventListener() {} },
    localStorage: { getItem: () => null },
    fetch: async () => ({ ok: true, json: () => catalog })
  };
  for (const [key, value] of Object.entries(globals)) {
    const before = Object.getOwnPropertyDescriptor(globalThis, key);
    t.after(() => before ? Object.defineProperty(globalThis, key, before) : delete globalThis[key]);
    Object.defineProperty(globalThis, key, { configurable: true, value });
  }
  await import('../app.mjs?' + encodeURIComponent(t.name));
  await setImmediate();
  return document.getElementById;
}

for (const arch of ['arm64', 'x86_64']) {
  test(`Mac with macOS 11-12 (${arch}) is offered no build`, async t => {
    const get = await open(t, `#apple/macos/legacy/${arch}`);
    assert.equal(get('title').textContent, 'Для этого устройства пока нет сборки');
    assert.equal(get('download').textContent, 'Открыть список файлов');
    assert.equal(get('download').href, RELEASES_URL);
    assert.equal(get('install').hidden, true);
    assert.equal(get('meta').textContent, '');
  });
  test(`Mac with macOS 13+ (${arch}) still gets 1.0.21`, async t => {
    const get = await open(t, `#apple/macos/modern/${arch}`);
    assert.equal(get('download').href, `${RELEASES_URL}/download/macos-v1.0.21/SubVost-VPN-macOS-${arch}-1.0.21.dmg`);
  });
}
test('Android 5 keeps its build', async t => {
  const get = await open(t, '#android/legacy');
  const { version } = JSON.parse(readFileSync(new URL('../updates/android-legacy-testing.json', import.meta.url), 'utf8'));
  assert.equal(get('download').href, `${RELEASES_URL}/download/android-v${version}/SubVost-VPN-Android-Legacy-${version}.apk`);
});
test('a Legacy build newer than 0.4.26 is offered again', () => {
  const tag = 'v0.4.27', name = 'SubVost-VPN-macOS-Legacy-arm64-0.4.27.dmg';
  const [build] = buildPublishedCatalog([{ tag_name: tag, assets: [{ name, size: 1, browser_download_url: `${RELEASES_URL}/download/${tag}/${name}` }] }])
    .filter(b => b.os === 'macos');
  assert.equal(build?.name, name);
});
