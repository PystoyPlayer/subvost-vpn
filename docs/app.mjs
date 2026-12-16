import { buildCatalog, buildPublishedCatalog, selectBuild, RELEASES_URL } from './lib/catalog.mjs?v=20261018-helper76';
import { initialSelection, choose } from './lib/selection.mjs?v=20261109-apple-family';
import { downloadChoice, MIRROR_ORIGIN } from './lib/mirror.mjs?v=20261215-android-mirror';

const $ = id => document.getElementById(id);
const onMirror = location.origin === MIRROR_ORIGIN;
const filesURL = onMirror ? `${MIRROR_ORIGIN}/files.html` : RELEASES_URL;
if (!onMirror) {
  for (const link of document.querySelectorAll('a[href$="files.html"]')) link.href = filesURL;
  const hint = document.querySelector('#android-install-conflict p')?.lastChild;
  if (hint) hint.textContent = hint.textContent.replace('с запасного сервера', 'заново');
}

let state = initialSelection();
let path = [];
let onResult = false;
let builds = buildPublishedCatalog([]);
let loading = true, catalogUnavailable = false, mirrorManifest = null;
const platforms = [['android','Android'], ['apple','Apple'], ['linux','Linux'], ['windows','Windows']];
const appleDevices = [['ios','iPhone и iPad'], ['macos','Mac'], ['tvos','Apple TV']];
const names = Object.fromEntries([...platforms, ...appleDevices]);
const appleMobileMinimum = 'iOS / iPadOS 16.7';
const version = {
  android:[['mobile','Android 6+'],['legacy','Android 5.0–5.1','Legacy'],['unsupported','Ниже Android 5']],
  tvos:[['mobile','tvOS 18+'],['unsupported','Ниже tvOS 18']],
  ios:[['mobile',appleMobileMinimum + '+'],['unsupported','Ниже ' + appleMobileMinimum]],
  macos:[['modern','macOS 13+'],['legacy','macOS 11–12','Legacy'],['unsupported','Ниже macOS 11']]
};
const architectures = {
  macos:[['arm64','Apple Silicon','Чипы Apple M'],['x86_64','Intel','Процессоры Intel']],
  windows:[['x64','Intel / AMD','64 бита · x64'],['arm64','ARM','64 бита · ARM64'],['x86','Intel / AMD','32 бита · x86']],
  linux:[['x86_64','Intel / AMD','64 бита · x86_64'],['arm64','ARM','64 бита · aarch64']]
};
const formats = { deb:'DEB · Debian и Ubuntu',rpm:'RPM · Fedora и openSUSE','pkg.tar.zst':'Пакет Arch Linux',AppImage:'AppImage','tar.gz':'Архив .tar.gz' };
const instructions = {
  android:'Откройте скачанный APK. Если Android запросит разрешение на установку, разрешите её для приложения, из которого открываете файл.',
  macos:'Откройте DMG и перетащите SubVost VPN в «Программы». Запустите приложение оттуда.',
  tvos:'Установите TestFlight на iPhone или iPad и Apple TV с одним аккаунтом App Store. Примите приглашение на телефоне, затем откройте TestFlight на Apple TV и установите SubVost.',
  windows:'Запустите установщик SubVost Connect и следуйте подсказкам Windows.',
  linux:'Установите пакет средствами своего дистрибутива. Для AppImage разрешите выполнение файла.'
};

function nextStep(s) {
  if (!s.os) return ['os','На какое устройство?','Можно скачать для себя или для другого устройства.',platforms];
  if (s.os === 'apple') return ['os','Какое устройство Apple?','Выберите устройство, на которое хотите установить SubVost.',appleDevices];
  if (s.variant === 'unsupported') return null;
  if (version[s.os] && !s.variant) {
    const hints = {tvos:'На Apple TV откройте «Настройки» → «Основные» → «Об этом устройстве».',android:'Посмотрите в настройках телефона, в разделе «О телефоне».',macos:'Откройте меню Apple и выберите «Об этом Mac».',ios:'Откройте «Настройки» → «Основные» → «Об этом устройстве».'};
    return ['variant','Какая версия системы?',hints[s.os === 'ipad' ? 'ios' : s.os],version[s.os]];
  }
  if (!s.arch) {
    const hints = {windows:'Windows 10 (1809+) или 11. Откройте «Параметры» → «Система» → «О системе» и посмотрите тип системы.',macos:'В меню Apple → «Об этом Mac» указано название чипа или процессора.',linux:'Команда uname -m в терминале покажет архитектуру.'};
    return ['arch','Какой процессор?',hints[s.os],architectures[s.os]];
  }
  if (s.os === 'linux' && !s.format) {
    const options = [...new Set(builds.filter(b => b.os === s.os && b.arch === s.arch && b.variant === s.variant).map(b => b.format))];
    if (!options.length) return null;
    return ['format','Какой пакет?','Выберите формат для своего дистрибутива.',options.map(f => [f,formats[f] || f])];
  }
  return null;
}

function route(moveFocus = false) {
  const parts = location.hash.slice(1).split('/').filter(Boolean);
  // Keep old iPad links working with the unified iPhone and iPad flow.
  if (parts[0] === 'ipad') parts[0] = 'ios';
  if (parts[0] === 'apple' && parts[1] === 'ipad') parts[1] = 'ios';
  // Preserve existing shared links while adding the Apple family step.
  if (appleDevices.some(([key]) => key === parts[0])) parts.unshift('apple');
  state = initialSelection();
  path = [];
  let step = nextStep(state);
  for (const part of parts) {
    if (!step || !step[3].some(([key]) => key === part)) break;
    const [field] = step;
    const picked = choose(state, field, part);
    if (field === 'arch' && state.os === 'macos') picked.variant = state.variant;
    state = picked;
    path.push(part);
    step = nextStep(state);
  }
  onResult = !step;
  $('step').hidden = onResult;
  $('result').hidden = !onResult;
  $('navigation').hidden = !path.length;
  const english = englishInvitation();
  $('back').lang = english ? 'en' : 'ru';
  $('back').textContent = english ? '←  Back' : '←  Назад';
  $('back').href = '#' + path.slice(0,-1).join('/');
  if (step) {
    const [field,question,hint,options] = step;
    $('question').textContent = question;
    $('hint').textContent = hint;
    const rows = options.map(([key,title,subtitle]) => {
      const row = document.createElement('a');
      row.className = 'row';
      row.href = '#' + [...path,key].join('/');
      const caption = document.createElement('span');
      caption.textContent = title;
      if (subtitle) {
        const small = document.createElement('small');
        small.textContent = subtitle;
        caption.append(small);
      }
      if (field === 'os') row.append(['apple','macos','linux','android'].includes(key) ? brandIcon(key === 'macos' ? 'apple' : key) : svgIcon(['ios','ipad'].includes(key) ? 'phone' : key === 'tvos' ? 'tv' : 'windows'));
      row.append(caption);
      return row;
    });
    $('choices').replaceChildren(...rows);
  } else renderResult();
  if (moveFocus) {
    for (const id of ['install','trouble']) $(id).open = false;
    const section = $(onResult ? 'result' : 'step');
    section.classList.remove('enter');
    void section.offsetWidth;
    section.classList.add('enter');
    $(onResult ? 'title' : 'question').focus({preventScroll:true});
    window.scrollTo(0,0);
  }
}

function action(caption,url) {
  $('download').href = url;
  $('download').textContent = caption;
  $('download').hidden = false;
}
function mobileInvitation() {
  return ['ios', 'ipad'].includes(state.os) && state.variant === 'mobile';
}
function englishInvitation() {
  return mobileInvitation() && /^en(?:-|$)/i.test(window.navigator.language);
}
function renderResult() {
  const build = selectBuild(builds,state);
  const supportedIOS = ['ios','ipad','tvos'].includes(state.os) && state.variant === 'mobile';
  $('download').hidden = true;
  $('download').removeAttribute('href');
  $('alternative').hidden = true;
  $('alternative').removeAttribute('href');
  const mobile = mobileInvitation();
  const english = englishInvitation();
  $('result').lang = english ? 'en' : 'ru';
  $('trouble-title').textContent = english ? 'Trouble downloading or installing?' : 'Проблема со скачиванием или установкой?';
  $('support-link').textContent = english ? 'Contact support' : 'Написать в поддержку';
  $('ios-invite').hidden = !mobile;
  $('ios-store').hidden = !mobile;
  if (mobile) $('download').setAttribute('aria-describedby', 'ios-code');
  else $('download').removeAttribute('aria-describedby');
  $('install').hidden = mobile || !(build || supportedIOS);
  $('trouble').hidden = false;
  $('flight').hidden = mobile || !supportedIOS;
  $('android-install-conflict').hidden = !(build && state.os === 'android');
  $('android-redownload').hidden = true;
  $('instruction').textContent = instructions[state.os] || '';
  $('meta').textContent = '';
  if (['ios','ipad','tvos'].includes(state.os)) {
    if (!supportedIOS) {
      $('title').textContent = state.os === 'tvos' ? 'Требуется tvOS 18+' : 'Требуется ' + appleMobileMinimum + '+';
      action('Выбрать другое устройство','#');
      return;
    }
    $('title').textContent = state.os === 'tvos' ? 'SubVost для Apple TV' : state.os === 'ipad' ? 'SubVost для iPad' : 'SubVost для iPhone и iPad';
    $('meta').textContent = state.os === 'tvos' ? 'tvOS 18+ · TestFlight. Откройте приглашение на iPhone или iPad.' : appleMobileMinimum + '+ · TestFlight';
    const open = english ? 'Open in TestFlight' : 'Открыть в TestFlight';
    if (mobile) {
      if (english) $('title').textContent = 'SubVost for iPhone and iPad';
      $('ios-invite').lang = english ? 'en' : 'ru';
      $('ios-first').textContent = english ? 'Install TestFlight.' : 'Установите TestFlight.';
      $('ios-second').textContent = english ? `Return here and tap “${open}”.` : `Вернитесь сюда и нажмите «${open}».`;
      $('ios-code').textContent = english ? 'No invitation code needed.' : 'Пригласительный код не нужен.';
      $('ios-store').href = $('flight').href;
      $('ios-store').textContent = english ? 'Get TestFlight on the App Store' : 'Скачать TestFlight в App Store';
    }
    action(open,'https://testflight.apple.com/join/XPHxBArP');
    return;
  }
  if (state.variant === 'unsupported') {
    $('title').textContent = state.os === 'android' ? 'Требуется Android 5+' : 'Требуется macOS 11+';
    action('Выбрать другое устройство','#');
    return;
  }
  if (!build) {
    $('title').textContent = loading ? 'Загружаем каталог…' : catalogUnavailable ? 'Каталог временно недоступен' : 'Для этого устройства пока нет сборки';
    if (!loading) action('Открыть список файлов',filesURL);
    return;
  }
  const system = state.os === 'android' ? (state.variant === 'mobile' ? 'Android 6+' : 'Android 5') : names[state.os];
  $('title').textContent = 'SubVost для ' + system;
  // Android shows decimal megabytes; the page says the same for Android (the re-download hint uses the same value).
  const size = state.os === 'android' ? (build.size / 1e6).toLocaleString('ru',{minimumFractionDigits:2,maximumFractionDigits:2})
    : (build.size / 1048576).toLocaleString('ru',{maximumFractionDigits:1});
  const cpu = architectures[state.os]?.find(([id]) => id === state.arch);
  const info = [build.version + (build.prerelease ? ' · бета' : ''),cpu && (state.os === 'macos' ? cpu[1] : state.arch),state.os === 'macos' && (state.variant === 'modern' ? 'macOS 13+' : 'macOS 11–12'),size + ' МБ'];
  if (state.os === 'android' && state.variant === 'legacy' && !build.prerelease) {
    info.push('С беты 0.2 нужна переустановка');
    $('instruction').textContent += ' Если у вас бета 0.2, сохраните ссылку подписки из бота перед переустановкой. После неё добавьте подписку снова. Если обновление не устанавливается поверх старой бета-версии, удалите её и установите приложение заново.';
  }
  $('meta').textContent = info.filter(Boolean).join(' · ');
  if (state.os === 'windows' && build.format === 'zip') $('instruction').textContent = 'Распакуйте ZIP в отдельную папку и запустите SubVost Connect.';
  const choice = downloadChoice(build,mirrorManifest,state.os);
  action('Скачать ' + build.format.toUpperCase(),choice.primary);
  if (state.os === 'android') {
    // The size as Android itself shows it (decimal megabytes), to compare with the downloaded file.
    const shown = (build.size / 1e6).toLocaleString('ru',{minimumFractionDigits:2,maximumFractionDigits:2});
    $('android-redownload').textContent = 'Если файл не устанавливается — скачайте его ещё раз: иногда загрузка повреждается в пути. Полный файл — ' + shown + ' МБ.';
    $('android-redownload').hidden = false;
  }
  if (choice.alternative) {
    $('alternative').textContent = choice.alternative.label;
    $('alternative').href = choice.alternative.url;
    $('alternative').hidden = false;
  }
}
function catalogChanged() {
  if (state.os === 'linux') route();
  else if (onResult) renderResult();
}
window.addEventListener('hashchange',() => route(true));
route();
function svgIcon(kind) {
  const paths = {
    cpu: '<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 1v5m6-5v5M9 18v5m6-5v5M1 9h5m-5 6h5m12-6h5m-5 6h5"/><rect x="9" y="9" width="6" height="6" rx="1"/>',
    tv: '<rect x="2" y="4" width="20" height="14" rx="2"/><path d="M8 22h8m-4-4v4"/>',
    phone: '<rect x="6" y="2" width="12" height="20" rx="3"/><path d="M10 5h4m-3 14h2"/>',
    windows: '<path d="M3 4h8v7H3zm10 0h8v7h-8zM3 13h8v7H3zm10 0h8v7h-8z"/>',
    download: '<path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/>',
    help: '<path d="m3 10 18-7-6 18-4-7-8-4Zm8 4L21 3"/>',
  };
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('class', 'icon');
  svg.setAttribute('fill', 'none'); svg.setAttribute('stroke', 'currentColor'); svg.setAttribute('stroke-width', '1.6');
  svg.setAttribute('stroke-linecap', 'round'); svg.setAttribute('stroke-linejoin', 'round');
  svg.innerHTML = paths[kind] ?? paths.cpu; // Static local icon paths only, never network content.
  return svg;
}
function brandIcon(name) {
  const img = document.createElement('img'); img.src = `icons/${name}.svg`; img.alt = ''; img.className = 'icon brand-symbol'; return img;
}
async function fetchJSON(url, timeout, headers = {}) {
  // AbortSignal.timeout is absent from Safari shipped with older supported Macs.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const response = await fetch(url, { signal: controller.signal, headers });
    if (!response.ok) throw new Error('Catalog unavailable');
    return await response.json();
  } finally { clearTimeout(timer); }
}
async function loadCatalog() {
  let snapshot = [];
  try {
    const data = await fetchJSON('./catalog.json?v=20261013-mac68', 5000);
    builds = buildPublishedCatalog(data.releases);
    snapshot = data.releases;
    catalogChanged();
  } catch { /* The live request can recover. */ }
  // Each host has its own catalog. Only fall back to the API if it is unavailable.
  if (snapshot.length) {
    loading = false;
    catalogChanged();
    return;
  }
  try {
    let cache;
    try { cache = JSON.parse(localStorage.getItem('subvost-public-releases-v3')); } catch { /* storage may be disabled */ }
    let releases;
    if (cache && Date.now() - cache.time >= 0 && Date.now() - cache.time < 600000) releases = cache.releases;
    else {
      releases = await fetchJSON('https://api.github.com/repos/PystoyPlayer/subvost-vpn/releases?per_page=100', 8000, { Accept: 'application/vnd.github+json' });
      const checked = buildCatalog(releases);
      if (!checked.length) throw new Error('No usable release assets');
      try { localStorage.setItem('subvost-public-releases-v3', JSON.stringify({ time: Date.now(), releases })); } catch { /* caching is optional */ }
    }
    builds = buildPublishedCatalog(releases);
  } catch {
    catalogUnavailable = true;
  }
  loading = false;
  catalogChanged();
}
loadCatalog();
if (onMirror) {
  fetchJSON(`${MIRROR_ORIGIN}/manifest.json`, 5000)
    .then(manifest => { mirrorManifest = manifest; })
    .catch(() => { /* GitHub remains available; unverified mirror options stay disabled. */ })
    .finally(() => { if (onResult) renderResult(); });
}
