import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { downloadSource, selectedDownload, downloadChoice, MIRROR_ORIGIN } from '../lib/mirror.mjs';
const build = { url: 'https://github.com/PystoyPlayer/subvost-vpn/releases/download/v0.4.12/SubVost-VPN-macOS-arm64-0.4.12.dmg', size: 123, sha256: 'a'.repeat(64) };
const entry = { source: build.url, url: `${MIRROR_ORIGIN}/releases/v0.4.12/SubVost-VPN-macOS-arm64-0.4.12.dmg`, size: build.size, sha256: build.sha256 };
test('verified exact asset uses mirror, preserving the original build', () => {
  assert.deepEqual(downloadSource(build, { schema: 1, assets: [entry] }), { url: entry.url, mirrored: true });
  assert.ok(build.url.startsWith('https://github.com/'));
});
test('absent, incomplete and mismatched manifests fail back to GitHub', () => {
  for (const manifest of [null, {}, { schema: 1, assets: [] }, ...[
    { size: 124 }, { sha256: 'b'.repeat(64) }, { url: entry.url + '?redirect=1' },
    { url: entry.url.replace('download.subvost.fun', 'evil.test') }, { source: build.url + '.exe' },
  ].map(changes => ({ schema: 1, assets: [{ ...entry, ...changes }] }))]) {
    assert.deepEqual(downloadSource(build, manifest), { url: build.url, mirrored: false });
  }
});
test('traversal and lookalike sources cannot become mirror paths', () => {
  for (const url of [build.url.replace('/v0.4.12/', '/../'), build.url.replace('github.com/', 'github.com.evil/'), build.url + '#x']) {
    assert.equal(downloadSource({ ...build, url }, { schema: 1, assets: [{ ...entry, source: url }] }).mirrored, false);
  }
});
test('malformed manifest entries cannot break the download selector', () => {
  assert.equal(downloadSource(build, { schema: 1, assets: [null, {}, entry] }).url, entry.url);
});
test('source selection defaults to GitHub, with a verified mirror as an explicit choice', () => {
  const manifest = { schema: 1, assets: [entry] };
  assert.equal(selectedDownload(build, null), build.url);
  assert.equal(selectedDownload(build, manifest), build.url);
  assert.equal(selectedDownload(build, manifest, 'mirror'), entry.url);
});
test('an unavailable mirror or unknown source never silently downloads from GitHub', () => {
  assert.equal(selectedDownload(build, null, 'mirror'), null);
  assert.equal(selectedDownload({ ...build, size: 456 }, { schema: 1, assets: [entry] }, 'mirror'), null);
  assert.equal(selectedDownload(build, null, 'untrusted'), null);
});
test('Android gets the verified mirror copy first and GitHub as the backup source', () => {
  const apk = { url: 'https://github.com/PystoyPlayer/subvost-vpn/releases/download/android-v1.1.0/SubVost-VPN-Android-1.1.0.apk', size: 60364103, sha256: 'c'.repeat(64) };
  const mirrored = { source: apk.url, url: `${MIRROR_ORIGIN}/releases/android-v1.1.0/SubVost-VPN-Android-1.1.0.apk`, size: apk.size, sha256: apk.sha256 };
  const manifest = { schema: 1, assets: [mirrored] };
  assert.deepEqual(downloadChoice(apk, manifest, 'android'), { primary: mirrored.url, alternative: { url: apk.url, label: 'Запасной источник: GitHub' } });
  // No manifest (GitHub Pages copy, or the mirror not answering) and a mismatched copy: GitHub only.
  assert.deepEqual(downloadChoice(apk, null, 'android'), { primary: apk.url, alternative: null });
  assert.deepEqual(downloadChoice({ ...apk, size: 1 }, manifest, 'android'), { primary: apk.url, alternative: null });
});
test('other systems keep GitHub first with the mirror as the second button', () => {
  assert.deepEqual(downloadChoice(build, { schema: 1, assets: [entry] }, 'macos'), { primary: build.url, alternative: { url: entry.url, label: 'Скачать тот же файл с сервера в РФ' } });
  assert.deepEqual(downloadChoice(build, null, 'windows'), { primary: build.url, alternative: null });
});
test('the page wires both buttons through downloadChoice', () => {
  const app = readFileSync(new URL('../app.mjs', import.meta.url), 'utf8');
  assert.match(app, /const choice = downloadChoice\(build,mirrorManifest,state\.os\);\n  action\('Скачать ' \+ build\.format\.toUpperCase\(\),choice\.primary\);/);
  assert.match(app, /if \(choice\.alternative\) \{\n    \$\('alternative'\)\.textContent = choice\.alternative\.label;\n    \$\('alternative'\)\.href = choice\.alternative\.url;/);
  assert.doesNotMatch(app, /downloadSource\(/);
});
