'use strict';

const $ = (s, el = document) => el.querySelector(s);
const APP_NAME = 'Brain Rot Hub';

// ================= Situs =================
const BUILTIN = [
  { id: 'youtube',  name: 'YouTube',  url: 'https://www.youtube.com/',    color: '#ff3d3d' },
  { id: 'whatsapp', name: 'WhatsApp', url: 'https://web.whatsapp.com/',   color: '#25d366', zoom: 0.85 },
  { id: 'telegram', name: 'Telegram', url: 'https://web.telegram.org/a/', color: '#2aabee' },
  { id: 'x',        name: 'X',        url: 'https://x.com/home',          color: '#e7e9ea' },
];
const PALETTE = ['#ff7a45', '#ffc53d', '#73d13d', '#36cfc9', '#40a9ff', '#9254de', '#f759ab', '#ff4d4f'];

function load(key, fallback) {
  try { const v = JSON.parse(localStorage.getItem(key)); if (v) return v; } catch { /* abaikan */ }
  return structuredClone(fallback);
}
function save(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* abaikan */ }
}

let services = load('hub.services', BUILTIN);
if (!Array.isArray(services) || !services.length) services = structuredClone(BUILTIN);
const saveServices = () => save('hub.services', services);
const svcById = (id) => services.find((s) => s.id === id);

// ================= Tata letak =================
const DEFAULT_LAYOUT = {
  count: 3,
  panes: [
    { service: 'youtube', size: 0.40 },
    { service: 'whatsapp', size: 0.30 },
    { service: 'telegram', size: 0.30 },
  ],
};
const layout = (() => {
  const l = load('hub.layout', DEFAULT_LAYOUT);
  if (!Array.isArray(l.panes) || l.panes.length !== 3) return structuredClone(DEFAULT_LAYOUT);
  if (l.count !== 2 && l.count !== 3) l.count = 3;
  return l;
})();
const saveLayout = () => save('hub.layout', layout);

const panesEl = $('#panes');
const paneEls = [];
const splitters = [];

function visible(i) { return i < layout.count; }

function applySizes() {
  paneEls.forEach((el, i) => {
    el.hidden = !visible(i);
    el.style.flex = `${layout.panes[i].size} 1 0`;
  });
  splitters.forEach((s, k) => { s.hidden = !visible(k + 1); });
  document.querySelectorAll('#layoutSwitch button').forEach((b) => b.classList.toggle('active', +b.dataset.count === layout.count));
}

function equalize() {
  for (let i = 0; i < layout.count; i++) layout.panes[i].size = 1 / layout.count;
}

function setCount(n) {
  if (n === layout.count) return;
  layout.count = n;
  equalize();
  saveLayout();
  applySizes();
  paneEls.forEach((pane, i) => {
    if (!visible(i)) {
      // Panel yang disembunyikan dihentikan supaya tidak makan memori / tetap bersuara.
      const wv = $('webview', pane); if (wv) wv.remove();
    } else if (!$('webview', pane)) {
      setService(i, layout.panes[i].service);
    }
  });
}

function normalizeUrl(u) {
  u = u.trim();
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(u)) u = 'https://' + u;
  return new URL(u).href;
}

function setService(i, id) {
  const pane = paneEls[i];
  const svc = svcById(id) || services[0];
  layout.panes[i].service = svc.id;
  saveLayout();
  pane.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.dataset.id === svc.id));
  if (!visible(i)) return;
  const wrap = $('.viewWrap', pane);
  let wv = $('webview', wrap);
  if (!wv) {
    wv = document.createElement('webview');
    wv.setAttribute('partition', 'persist:hub');
    wv.setAttribute('allowpopups', '');
    wv.addEventListener('dom-ready', () => {
      const cur = svcById(layout.panes[i].service);
      wv.setAudioMuted(pane.classList.contains('muted'));
      wv.setZoomFactor((cur && cur.zoom) || 1);
      applySink(i);
    });
    wv.addEventListener('page-favicon-updated', (e) => {
      const cur = svcById(layout.panes[i].service);
      const icon = e.favicons && e.favicons[0];
      if (cur && icon && /^https:/.test(icon) && cur.icon !== icon) {
        cur.icon = icon; saveServices(); renderAllTabs();
      }
    });
    wrap.appendChild(wv);
  }
  wv.src = svc.url;
}

function tabIcon(svc) {
  const dot = document.createElement('i');
  dot.style.background = svc.color;
  if (!svc.icon) return dot;
  const img = document.createElement('img');
  img.src = svc.icon;
  img.alt = '';
  img.onerror = () => img.replaceWith(dot);
  return img;
}

function renderTabs(i) {
  const pane = paneEls[i];
  const tabs = $('.tabs', pane);
  tabs.innerHTML = '';
  for (const svc of services) {
    const b = document.createElement('button');
    b.className = 'tab' + (layout.panes[i].service === svc.id ? ' active' : '');
    b.dataset.id = svc.id;
    b.title = svc.url;
    b.append(tabIcon(svc), document.createTextNode(svc.name));
    b.onclick = () => {
      if (layout.panes[i].service === svc.id) {
        const wv = $('webview', pane); if (wv) wv.loadURL(svc.url);
      } else setService(i, svc.id);
    };
    tabs.appendChild(b);
  }
  const add = document.createElement('button');
  add.className = 'tab addTab';
  add.title = 'Tambah atau atur situs';
  add.textContent = '+';
  add.onclick = openSites;
  tabs.appendChild(add);
}
function renderAllTabs() { paneEls.forEach((_, i) => renderTabs(i)); }

layout.panes.forEach((p, i) => {
  const pane = $('#paneTpl').content.firstElementChild.cloneNode(true);
  $('.back', pane).onclick = () => { const wv = $('webview', pane); if (wv && wv.canGoBack()) wv.goBack(); };
  $('.reload', pane).onclick = () => { const wv = $('webview', pane); if (wv) wv.reload(); };
  $('.mute', pane).onclick = () => {
    const muted = pane.classList.toggle('muted');
    layout.panes[i].muted = muted; saveLayout();
    const wv = $('webview', pane); if (wv) try { wv.setAudioMuted(muted); } catch { /* belum siap */ }
  };
  if (p.muted) pane.classList.add('muted');
  const sel = $('.sinkSel', pane);
  sel.onfocus = refreshSinkOptions;
  sel.onchange = () => { layout.panes[i].sink = sel.value; saveLayout(); applySink(i); };
  // Gulir tab ke samping dengan roda mouse.
  $('.tabs', pane).addEventListener('wheel', (e) => { e.currentTarget.scrollLeft += e.deltaY; }, { passive: true });

  if (i > 0) { const s = makeSplitter(i - 1); splitters.push(s); panesEl.appendChild(s); }
  panesEl.appendChild(pane);
  paneEls.push(pane);
});
renderAllTabs();
applySizes();
layout.panes.forEach((p, i) => setService(i, p.service));

document.querySelectorAll('#layoutSwitch button').forEach((b) => { b.onclick = () => setCount(+b.dataset.count); });

function makeSplitter(above) {
  const s = document.createElement('div');
  s.className = 'splitter';
  s.title = 'Tarik untuk mengubah ukuran, klik dua kali untuk menyamakan';
  s.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    s.setPointerCapture(e.pointerId);
    document.body.classList.add('dragging');
    const a = paneEls[above], b = paneEls[above + 1];
    const startY = e.clientY;
    const ha = a.getBoundingClientRect().height, hb = b.getBoundingClientRect().height;
    const total = layout.panes[above].size + layout.panes[above + 1].size;
    const move = (ev) => {
      const na = Math.max(80, Math.min(ha + hb - 80, ha + ev.clientY - startY));
      layout.panes[above].size = total * (na / (ha + hb));
      layout.panes[above + 1].size = total - layout.panes[above].size;
      applySizes();
    };
    const up = () => {
      document.body.classList.remove('dragging');
      s.removeEventListener('pointermove', move);
      s.removeEventListener('pointerup', up);
      saveLayout();
    };
    s.addEventListener('pointermove', move);
    s.addEventListener('pointerup', up);
  });
  s.addEventListener('dblclick', () => { equalize(); applySizes(); saveLayout(); });
  return s;
}

// ================= Kelola situs =================
const sitesDlg = $('#sitesDlg');

function renderSiteList() {
  const list = $('#siteList');
  list.innerHTML = '';
  services.forEach((svc, idx) => {
    const row = document.createElement('div');
    row.className = 'siteRow';
    const name = document.createElement('div');
    name.className = 'siteName';
    name.append(tabIcon(svc), document.createTextNode(svc.name));
    const url = document.createElement('div');
    url.className = 'siteUrl';
    url.textContent = svc.url;
    const info = document.createElement('div');
    info.className = 'siteInfo';
    info.append(name, url);

    const up = document.createElement('button');
    up.className = 'icon'; up.title = 'Geser ke kiri'; up.textContent = '↑';
    up.disabled = idx === 0;
    up.onclick = () => { services.splice(idx - 1, 0, services.splice(idx, 1)[0]); sitesChanged(); };
    const del = document.createElement('button');
    del.className = 'icon danger'; del.title = 'Hapus'; del.textContent = '✕';
    del.disabled = services.length === 1;
    del.onclick = () => { services.splice(idx, 1); sitesChanged(); };
    row.append(info, up, del);
    list.appendChild(row);
  });
  const missing = BUILTIN.filter((b) => !svcById(b.id));
  $('#restoreSites').hidden = !missing.length;
}

function sitesChanged() {
  saveServices();
  renderSiteList();
  renderAllTabs();
  layout.panes.forEach((p, i) => { if (!svcById(p.service)) setService(i, services[0].id); });
}

function openSites() {
  $('#siteErr').textContent = '';
  renderSiteList();
  sitesDlg.showModal();
  $('#siteName').focus();
}

$('#siteForm').onsubmit = (e) => {
  e.preventDefault();
  const name = $('#siteName').value.trim();
  let url;
  try { url = normalizeUrl($('#siteUrl').value); } catch { $('#siteErr').textContent = 'Alamat situs tidak valid.'; return; }
  if (!name) { $('#siteErr').textContent = 'Isi nama situsnya.'; return; }
  const id = 'site-' + Date.now().toString(36);
  services.push({ id, name, url, color: PALETTE[services.length % PALETTE.length], zoom: +$('#siteZoom').value || 1 });
  $('#siteName').value = ''; $('#siteUrl').value = ''; $('#siteZoom').value = '1';
  $('#siteErr').textContent = '';
  sitesChanged();
};
$('#restoreSites').onclick = () => {
  for (const b of BUILTIN) if (!svcById(b.id)) services.push(structuredClone(b));
  sitesChanged();
};
$('#sitesClose').onclick = () => sitesDlg.close();
$('#sitesBtn').onclick = openSites;

// ---------- Audio per panel ----------
// Dijalankan di dalam halaman: arahkan semua <audio>/<video> dan AudioContext
// ke perangkat dengan nama tertentu lewat setSinkId.
const SINK_SCRIPT = (label) => `(async (label) => {
  const w = window;
  if (!w.__hub) {
    const hub = w.__hub = { id: '', ctxs: new Set() };
    const apply = (el) => {
      if (el && el.setSinkId && el.sinkId !== hub.id) el.setSinkId(hub.id).catch(() => {});
    };
    hub.applyAll = () => {
      document.querySelectorAll('audio,video').forEach(apply);
      hub.ctxs.forEach((c) => { if (c.sinkId !== hub.id) c.setSinkId(hub.id).catch(() => {}); });
    };
    document.addEventListener('play', (e) => apply(e.target), true);
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () { apply(this); return play.apply(this, arguments); };
    const AC = w.AudioContext;
    if (AC && AC.prototype.setSinkId) {
      w.AudioContext = class extends AC {
        constructor(...a) { super(...a); hub.ctxs.add(this); if (hub.id) this.setSinkId(hub.id).catch(() => {}); }
      };
    }
  }
  let id = '';
  if (label) {
    const outs = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audiooutput');
    const d = outs.find((d) => d.label === label) || outs.find((d) => d.label.startsWith(label.split(' (')[0]));
    if (!d) return { ok: false, labels: outs.map((d) => d.label) };
    id = d.deviceId;
  }
  w.__hub.id = id;
  w.__hub.applyAll();
  return { ok: true };
})(${JSON.stringify(label)})`;

let audioDevices = [];

function shortName(name) { return name.split(' (')[0]; }

async function refreshSinkOptions() {
  try {
    const d = await window.hub.call('devices');
    audioDevices = Array.isArray(d) ? d : [d];
  } catch (e) { console.warn(e); }
  paneEls.forEach((pane, i) => {
    const sel = $('.sinkSel', pane);
    const want = layout.panes[i].sink || '';
    sel.innerHTML = '';
    sel.add(new Option('Default', ''));
    for (const dev of audioDevices) sel.add(new Option(shortName(dev.name), dev.name));
    if (want && !audioDevices.some((d) => d.name === want)) sel.add(new Option(shortName(want) + ' (tidak ada)', want));
    sel.value = want;
    $('.sink', pane).classList.toggle('custom', !!want);
    $('.sink', pane).classList.toggle('missing', !!want && !audioDevices.some((d) => d.name === want));
  });
}

async function applySink(i) {
  const pane = paneEls[i];
  const wv = $('webview', pane);
  const label = layout.panes[i].sink || '';
  $('.sink', pane).classList.toggle('custom', !!label);
  if (!wv) return;
  try {
    const r = await wv.executeJavaScript(SINK_SCRIPT(label));
    $('.sink', pane).classList.toggle('missing', !r.ok);
  } catch (e) { console.warn('[sink]', e); }
}

// ================= Media bar =================
const PLAY = 'M8 5v14l11-7z';
const PAUSE = 'M6 5h4v14H6zm8 0h4v14h-4z';
let selfName = 'electron';
let sessions = [];
let current = null;          // sesi media yang sedang dikontrol
let pinnedApp = null;        // sumber yang dipilih manual
let lastFetch = 0;

const fmt = (s) => {
  if (!isFinite(s) || s < 0) s = 0;
  s = Math.floor(s);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

function isSelf(name) {
  const a = name.toLowerCase().replace(/\s+/g, '');
  return a.startsWith(selfName.toLowerCase().replace(/\s+/g, '')) || a.includes('electron') || a.includes('brainrothub');
}

function appLabel(app) {
  if (!app) return '—';
  const a = app.toLowerCase();
  if (a.includes('spotify')) return 'Spotify';
  if (isSelf(app)) return 'Panel';
  if (a.includes('chrome')) return 'Chrome';
  if (a.includes('msedge')) return 'Edge';
  return app.replace(/\.exe$/i, '').split('!').pop();
}

function chooseSession() {
  if (!sessions.length) return null;
  if (pinnedApp) {
    const p = sessions.find((s) => s.app === pinnedApp);
    if (p) return p;
  }
  return sessions.find((s) => s.status === 'Playing' && /spotify/i.test(s.app))
      || sessions.find((s) => s.status === 'Playing')
      || sessions.find((s) => /spotify/i.test(s.app))
      || sessions[0];
}

function render() {
  const s = current;
  const src = $('#source');
  if (!s) {
    $('#title').textContent = 'Tidak ada yang diputar';
    $('#artist').textContent = 'Putar sesuatu di Spotify atau di salah satu panel';
    $('#art').style.backgroundImage = '';
    src.textContent = '—'; src.className = '';
    $('#toggleIcon').setAttribute('d', PLAY);
    $('#fill').style.width = '0';
    $('#pos').textContent = $('#dur').textContent = '0:00';
    return;
  }
  $('#title').textContent = s.title || '(tanpa judul)';
  $('#artist').textContent = [s.artist, s.album].filter(Boolean).join(' · ') || appLabel(s.app);
  $('#art').style.backgroundImage = s.art ? `url("${s.art}")` : '';
  src.textContent = appLabel(s.app) + (sessions.length > 1 ? ` (${sessions.length})` : '');
  src.className = /spotify/i.test(s.app) ? 'spotify' : '';
  $('#toggleIcon').setAttribute('d', s.status === 'Playing' ? PAUSE : PLAY);
  renderProgress();
}

function renderProgress() {
  const s = current;
  if (!s || !s.duration) { $('#fill').style.width = '0'; return; }
  let pos = s.position;
  if (s.status === 'Playing') pos += (Date.now() - lastFetch) / 1000;
  pos = Math.min(pos, s.duration);
  $('#fill').style.width = `${(pos / s.duration) * 100}%`;
  $('#pos').textContent = fmt(pos);
  $('#dur').textContent = fmt(s.duration);
}

async function pollMedia() {
  try {
    const data = await window.hub.call('media');
    sessions = Array.isArray(data) ? data : (data ? [data] : []);
    lastFetch = Date.now();
    current = chooseSession();
    render();
  } catch (e) { console.warn(e); }
}

async function ctl(action, extra = {}) {
  if (!current) return;
  try { await window.hub.call('mediaCtl', { app: current.app, action, ...extra }); } catch (e) { console.warn(e); }
  setTimeout(pollMedia, 250);
}

$('#toggle').onclick = () => ctl('toggle');
$('#next').onclick = () => ctl('next');
$('#prev').onclick = () => ctl('prev');
$('#bar').onclick = (e) => {
  if (!current || !current.duration) return;
  const r = e.currentTarget.getBoundingClientRect();
  ctl('seek', { seconds: ((e.clientX - r.left) / r.width) * current.duration });
};
$('#source').onclick = () => {
  if (sessions.length < 2) return;
  const i = sessions.findIndex((s) => s.app === (current && current.app));
  pinnedApp = sessions[(i + 1) % sessions.length].app;
  current = chooseSession();
  render();
};

// ================= Panel audio =================
const panel = $('#audioPanel');
let devices = [];

async function loadAudio() {
  const list = $('#appList');
  list.innerHTML = '<div class="empty">Memuat…</div>';
  try {
    const [devs, apps] = await Promise.all([window.hub.call('devices'), window.hub.call('sessions')]);
    devices = Array.isArray(devs) ? devs : [devs];
    const items = (Array.isArray(apps) ? apps : [apps]).filter(Boolean);
    items.sort((a, b) => (b.active - a.active) || a.name.localeCompare(b.name));
    list.innerHTML = '';
    if (!items.length) { list.innerHTML = '<div class="empty">Belum ada aplikasi yang memakai audio.</div>'; return; }
    for (const a of items) list.appendChild(appRow(a));
  } catch (e) {
    list.innerHTML = '';
    const err = document.createElement('div');
    err.className = 'err';
    err.textContent = 'Gagal membaca audio: ' + e.message;
    list.appendChild(err);
  }
}

function prettyApp(name) {
  if (isSelf(name)) return `${APP_NAME} (semua panel)`;
  const map = { spotify: 'Spotify', chrome: 'Google Chrome', msedge: 'Microsoft Edge', discord: 'Discord', steam: 'Steam', zoom: 'Zoom', telegram: 'Telegram', whatsapp: 'WhatsApp' };
  return map[name.toLowerCase()] || name;
}

function appRow(a) {
  const el = document.createElement('div');
  el.className = 'app' + (a.muted ? ' muted' : '');
  el.innerHTML = `
    <div class="appHead"><span class="dot ${a.active ? 'live' : ''}"></span><span class="appName"></span></div>
    <div class="appRow">
      <select></select>
      ${a.volume == null ? '' : '<input type="range" min="0" max="100">'}
      ${a.volume == null ? '' : `<button class="icon muteApp" title="Bisukan">${$('.mute svg').outerHTML}</button>`}
    </div>`;
  $('.appName', el).textContent = prettyApp(a.name);
  const sel = $('select', el);
  sel.add(new Option('Default Windows', ''));
  for (const d of devices) sel.add(new Option(d.name + (d.isDefault ? ' • default' : ''), d.id));
  sel.value = devices.some((d) => d.id === a.deviceId) ? a.deviceId : '';
  sel.onchange = async () => {
    sel.disabled = true;
    try { await window.hub.call('setDevice', { app: a.name, deviceId: sel.value }); }
    catch (e) { alert('Gagal mengubah jalur audio: ' + e.message); }
    sel.disabled = false;
  };
  const range = $('input', el);
  if (range) {
    range.value = Math.round(a.volume * 100);
    let t;
    range.oninput = () => {
      clearTimeout(t);
      t = setTimeout(() => window.hub.call('setVolume', { app: a.name, volume: range.value / 100 }), 60);
    };
    $('.muteApp', el).onclick = async () => {
      const muted = !el.classList.contains('muted');
      el.classList.toggle('muted', muted);
      await window.hub.call('setMute', { app: a.name, muted });
    };
  }
  return el;
}

$('#audioBtn').onclick = () => {
  panel.hidden = !panel.hidden;
  if (!panel.hidden) loadAudio();
};
$('#audioClose').onclick = () => { panel.hidden = true; };
$('#audioRefresh').onclick = loadAudio;
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') panel.hidden = true; });

// ================= Mulai =================
(async () => {
  try { selfName = await window.hub.selfProcess(); } catch { /* biarkan default */ }
  refreshSinkOptions();
  setTimeout(pollMedia, 1500);
  setInterval(pollMedia, 2000);
  setInterval(renderProgress, 500);
})();
