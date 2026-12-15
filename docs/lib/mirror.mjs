// Only verified copies of the exact published asset become a mirror option.
export const MIRROR_ORIGIN = 'https://download.subvost.fun';
const PREFIX = 'https://github.com/PystoyPlayer/subvost-vpn/releases/download/';

export function downloadSource(build, manifest) {
  const fallback = { url: build.url, mirrored: false };
  if (!build.url?.startsWith(PREFIX) || manifest?.schema !== 1 || !Array.isArray(manifest.assets)) return fallback;
  const path = build.url.slice(PREFIX.length);
  if (!/^[A-Za-z0-9.+_-]+\/[A-Za-z0-9.+_-]+$/.test(path)) return fallback;
  const expected = `${MIRROR_ORIGIN}/releases/${path}`;
  const entry = manifest.assets.find(asset => asset?.source === build.url);
  if (!entry || entry.url !== expected || entry.size !== build.size || !/^[a-f0-9]{64}$/.test(entry.sha256)) return fallback;
  if (build.sha256 && build.sha256 !== entry.sha256) return fallback;
  return { url: expected, mirrored: true };
}

// Which button gets which source. Android files come from our server first: it serves APKs without byte ranges,
// so Chrome on Android cannot split the download into parallel slices (15.12: two users got APKs with zero-filled
// holes exactly where its second and third slices start). GitHub stays the backup source. Other systems keep GitHub
// first. Without a verified mirror copy there is only the GitHub button.
export function downloadChoice(build, manifest, os) {
  const mirror = downloadSource(build, manifest);
  if (!mirror.mirrored) return { primary: build.url, alternative: null };
  if (os === 'android') return { primary: mirror.url, alternative: { url: build.url, label: 'Запасной источник: GitHub' } };
  return { primary: build.url, alternative: { url: mirror.url, label: 'Скачать тот же файл с сервера в РФ' } };
}

// An explicit mirror choice must never silently download from another source.
export function selectedDownload(build, manifest, source = 'github') {
  if (source === 'github') return build.url;
  if (source !== 'mirror') return null;
  const mirror = downloadSource(build, manifest);
  return mirror.mirrored ? mirror.url : null;
}
