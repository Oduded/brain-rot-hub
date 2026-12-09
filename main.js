const { app, BrowserWindow, ipcMain, screen, shell, session } = require('electron');
const { spawn } = require('child_process');
const path = require('path');
const readline = require('readline');

const APP_NAME = 'Brain Rot Hub';
const APP_ID = 'BrainRotHub';
app.setName(APP_NAME);
// Tetap pakai folder data lama supaya login (YouTube, WhatsApp, dll.) tidak hilang.
app.setPath('userData', path.join(app.getPath('appData'), 'Hub'));
app.setAppUserModelId(APP_ID);

// "Brain Rot Hub.exe --make-shortcuts <folder> ...": buat shortcut lalu keluar (dipakai install.ps1).
const mkIdx = process.argv.indexOf('--make-shortcuts');
if (mkIdx >= 0) app.whenReady().then(() => {
  const fs = require('fs');
  let code = 0;
  for (const dir of process.argv.slice(mkIdx + 1)) {
    try {
      fs.mkdirSync(dir, { recursive: true });
      const ok = shell.writeShortcutLink(path.join(dir, `${APP_NAME}.lnk`), 'create', {
        target: process.execPath,
        cwd: path.dirname(process.execPath),
        icon: path.join(__dirname, 'assets', 'icon.ico'),
        iconIndex: 0,
        appUserModelId: APP_ID,
        description: 'YouTube, WhatsApp, Telegram, X dan kontrol Spotify dalam satu layar',
      });
      if (!ok) code = 1;
    } catch (e) {
      console.error(e);
      code = 1;
    }
  }
  app.exit(code);
});

const gotLock = mkIdx < 0 && app.requestSingleInstanceLock();
if (!gotLock) {
  if (mkIdx < 0) app.quit();
} else {
  app.on('second-instance', () => {
    const w = BrowserWindow.getAllWindows()[0];
    if (w) { if (w.isMinimized()) w.restore(); w.show(); w.focus(); }
  });
}

// Situs seperti WhatsApp Web menolak browser yang mengaku "Electron".
app.userAgentFallback = app.userAgentFallback
  .replace(/\s?Electron\/\S+/, '')
  .replace(/\s?(Brain\s?Rot\s?)?Hub\/\S+/i, '');

// ---------- Helper Windows (audio + media) ----------
let helper = null;
let nextId = 1;
const pending = new Map();

function startHelper() {
  const script = path.join(__dirname, 'helper', 'helper.ps1');
  helper = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script], {
    windowsHide: true,
  });
  const rl = readline.createInterface({ input: helper.stdout });
  rl.on('line', (line) => {
    let msg;
    try { msg = JSON.parse(line); } catch { return; }
    if (msg.id == null) return;
    const p = pending.get(msg.id);
    if (!p) return;
    pending.delete(msg.id);
    msg.ok ? p.resolve(msg.data) : p.reject(new Error(msg.error));
  });
  helper.stderr.on('data', (d) => console.error('[helper]', d.toString()));
  helper.on('exit', () => {
    for (const p of pending.values()) p.reject(new Error('Helper berhenti'));
    pending.clear();
    helper = null;
    if (!app.isQuitting) setTimeout(startHelper, 2000);
  });
}

function callHelper(req) {
  return new Promise((resolve, reject) => {
    if (!helper) return reject(new Error('Helper belum siap'));
    const id = nextId++;
    pending.set(id, { resolve, reject });
    helper.stdin.write(JSON.stringify({ ...req, id }) + '\n');
    setTimeout(() => {
      if (pending.has(id)) { pending.delete(id); reject(new Error('Helper timeout')); }
    }, 15000);
  });
}

ipcMain.handle('helper', (_e, req) => callHelper(req));
ipcMain.handle('self-process', () => path.parse(process.execPath).name);

// ---------- Jendela ----------
function pickDisplay() {
  const displays = screen.getAllDisplays();
  return displays.find((d) => d.size.height > d.size.width) || screen.getPrimaryDisplay();
}

function createWindow() {
  const d = pickDisplay();
  const win = new BrowserWindow({
    ...d.workArea,
    backgroundColor: '#0e0f13',
    autoHideMenuBar: true,
    title: APP_NAME,
    icon: path.join(__dirname, 'assets', 'icon.ico'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      webviewTag: true,
      contextIsolation: true,
    },
  });
  // Info untuk taskbar: pin dari jendela ini akan membuka aplikasi yang benar.
  win.setAppDetails({
    appId: APP_ID,
    appIconPath: path.join(__dirname, 'assets', 'icon.ico'),
    appIconIndex: 0,
    relaunchCommand: `"${process.execPath}"`,
    relaunchDisplayName: APP_NAME,
  });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.maximize();
}

// Link yang membuka jendela baru: login Google tetap di dalam app, sisanya ke browser biasa.
app.on('web-contents-created', (_e, wc) => {
  if (wc.getType() !== 'webview') return;
  wc.setWindowOpenHandler(({ url }) => {
    if (/accounts\.google\.com|accounts\.youtube\.com/.test(url)) {
      return { action: 'allow', overrideBrowserWindowOptions: { autoHideMenuBar: true, width: 500, height: 700 } };
    }
    shell.openExternal(url);
    return { action: 'deny' };
  });
});

app.whenReady().then(() => {
  if (!gotLock) return;
  // Agar panel bisa melihat nama perangkat audio (untuk memilih jalur suara per panel).
  session.fromPartition('persist:hub').setPermissionCheckHandler(() => true);
  startHelper();
  createWindow();
});

app.on('before-quit', () => {
  app.isQuitting = true;
  if (helper) helper.kill();
});
app.on('window-all-closed', () => app.quit());
