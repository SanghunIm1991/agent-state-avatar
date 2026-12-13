'use strict';
// Electron の main プロセス: 透明で枠なしの小さなウィンドウに顔を表示する。
// 状態は state-reader（ファイルの受け口）から受け取り、画面（renderer）へ送る。外部へは通信しない。

const { app, BrowserWindow, Menu, ipcMain, screen } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const config = require('./src/config');
const { createStateReader } = require('./src/state-reader');

let win = null;
let reader = null;
let lastSnapshot = { state: 'idle', sessionId: null, sessions: [] };
let pinnedId = null;
let drag = null;

const STATE_LABEL = {
  idle: '待機', thinking: '考え中', tool: 'ツール実行中', waiting: '判断待ち', done: '完了', failed: '失敗',
};

function stateFile() {
  return path.join(app.getPath('userData'), 'window-state.json');
}

function isOnScreen(x, y) {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
  const rect = { x: Math.round(x), y: Math.round(y), width: config.WINDOW_WIDTH, height: config.WINDOW_HEIGHT };
  const d = screen.getDisplayMatching(rect);
  const a = d.workArea;
  // 顔の中心が作業領域に入っていること
  const cx = rect.x + rect.width / 2;
  const cy = rect.y + rect.height / 2;
  return cx >= a.x && cx < a.x + a.width && cy >= a.y && cy < a.y + a.height;
}

function loadPosition() {
  try {
    const s = JSON.parse(fs.readFileSync(stateFile(), 'utf8'));
    if (s && isOnScreen(s.x, s.y)) return { x: Math.round(s.x), y: Math.round(s.y) };
  } catch {
    // 無い・壊れている: 既定の位置
  }
  return null;
}

function savePosition() {
  if (!win || win.isDestroyed()) return;
  const [x, y] = win.getPosition();
  try {
    fs.mkdirSync(app.getPath('userData'), { recursive: true });
    fs.writeFileSync(stateFile(), JSON.stringify({ x, y }));
  } catch {
    // 保存できなくても動作には影響させない
  }
}

function defaultPosition() {
  const a = screen.getPrimaryDisplay().workArea;
  return { x: a.x + a.width - config.WINDOW_WIDTH - 24, y: a.y + a.height - config.WINDOW_HEIGHT - 24 };
}

function isOwn(event) {
  return win && !win.isDestroyed() && event.sender === win.webContents;
}
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

function showMenu() {
  const snap = lastSnapshot;
  const hhmm = (ms) => {
    if (ms == null) return '--:--';
    const d = new Date(ms);
    return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  };
  const items = [{ label: '表示するセッション', enabled: false }];
  if (snap.sessions.length === 0) {
    items.push({ label: 'セッションはありません', enabled: false });
  } else {
    const pinnedExists = snap.sessions.some((s) => s.sessionId === pinnedId);
    for (const s of snap.sessions) {
      items.push({
        label: `${s.sessionId.slice(0, 8)}  ${STATE_LABEL[s.state] || s.state}  ${hhmm(s.startedAt)}`,
        type: 'radio',
        checked: pinnedExists && s.sessionId === pinnedId,
        click: () => {
          pinnedId = s.sessionId;
          reader.setPinned(pinnedId);
        },
      });
    }
    items.push({
      label: '自動（最も先に立ち上げたもの）',
      type: 'radio',
      checked: !pinnedExists,
      click: () => {
        pinnedId = null;
        reader.setPinned(null);
      },
    });
  }
  items.push({ type: 'separator' }, { label: '終了', click: () => app.quit() });
  Menu.buildFromTemplate(items).popup({ window: win });
}

function createWindow() {
  const pos = loadPosition() || defaultPosition();
  win = new BrowserWindow({
    width: config.WINDOW_WIDTH,
    height: config.WINDOW_HEIGHT,
    x: pos.x,
    y: pos.y,
    transparent: true,
    frame: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    hasShadow: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.webContents.on('did-finish-load', () => win.webContents.send('avatar:state', lastSnapshot));
  win.on('closed', () => {
    win = null;
  });
}

ipcMain.on('avatar:set-ignore-mouse', (event, v) => {
  if (!isOwn(event) || typeof v !== 'boolean') return;
  win.setIgnoreMouseEvents(v, { forward: true });
});
ipcMain.on('avatar:drag-start', (event, x, y) => {
  if (!isOwn(event) || !isNum(x) || !isNum(y)) return;
  const [wx, wy] = win.getPosition();
  drag = { px: x, py: y, wx, wy };
});
ipcMain.on('avatar:drag-move', (event, x, y) => {
  if (!isOwn(event) || !drag || !isNum(x) || !isNum(y)) return;
  win.setBounds({
    x: Math.round(drag.wx + (x - drag.px)),
    y: Math.round(drag.wy + (y - drag.py)),
    width: config.WINDOW_WIDTH,
    height: config.WINDOW_HEIGHT,
  });
});
ipcMain.on('avatar:drag-end', (event) => {
  if (!isOwn(event)) return;
  drag = null;
  savePosition();
});
ipcMain.on('avatar:show-menu', (event) => {
  if (!isOwn(event)) return;
  showMenu();
});

app.whenReady().then(() => {
  console.log(`[avatar] 状態のフォルダ: ${config.STATE_DIR}`);
  reader = createStateReader({
    dir: config.STATE_DIR,
    intervalMs: config.POLL_INTERVAL_MS,
    doneToIdleMs: config.DONE_TO_IDLE_MS,
    staleMs: config.STALE_MS,
    onSnapshot: (snap) => {
      lastSnapshot = snap;
      if (win && !win.isDestroyed()) win.webContents.send('avatar:state', snap);
    },
  });
  createWindow();
  reader.start();
});

app.on('window-all-closed', () => {
  if (reader) reader.stop();
  app.quit();
});
