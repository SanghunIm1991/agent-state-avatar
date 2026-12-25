'use strict';
// Electron の main プロセス: 動いている Claude Code ごとに、透明で枠なしの小さなウィンドウを 1 つ開き、顔を表示する。
// 状態は state-reader（ファイルの受け口）から受け取り、画面（renderer）へ送る。外部へは通信しない。

const { app, BrowserWindow, Menu, ipcMain, screen } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const config = require('./src/config');
const { createStateReader } = require('./src/state-reader');
const { createProcessChecker } = require('./src/process-check');
const A = require('./src/avatar-logic');

const SIZE = config.WINDOW_SIZE;
const SLEEP = 'sleep'; // Claude Code が 1 つも動いていないときに出す、眠った顔

const STATE_LABEL = {
  idle: '待機', thinking: '考え中', tool: 'ツール実行中', waiting: '判断待ち', done: '完了', failed: '失敗',
};

const windows = new Map(); // key -> { win, view: { character, state }, info, drag }
let assigned = new Map(); // key -> { sessionId, character }
let positions = {}; // キャラクターの id -> { x, y }
let reader = null;
let quitting = false;

// ---- 位置

const positionFile = () => path.join(app.getPath('userData'), 'window-state.json');

function loadPositions() {
  try {
    return A.parsePositions(fs.readFileSync(positionFile(), 'utf8'));
  } catch {
    return {}; // 無い: 既定の位置
  }
}

function rememberPosition(item) {
  if (item.win.isDestroyed()) return;
  const [x, y] = item.win.getPosition();
  positions[item.view.character] = { x, y };
}

function savePositions() {
  try {
    fs.mkdirSync(app.getPath('userData'), { recursive: true });
    fs.writeFileSync(positionFile(), JSON.stringify({ positions }));
  } catch {
    // 保存できなくても動作には影響させない
  }
}

function isOnScreen({ x, y }) {
  const a = screen.getDisplayMatching({ x, y, width: SIZE, height: SIZE }).workArea;
  // 顔の中心が作業領域に入っていること
  const cx = x + SIZE / 2;
  const cy = y + SIZE / 2;
  return cx >= a.x && cx < a.x + a.width && cy >= a.y && cy < a.y + a.height;
}

// ---- ウィンドウ

function send(item) {
  if (!item.win.isDestroyed()) item.win.webContents.send('avatar:view', item.view);
}

function openWindow(key, view, info) {
  const saved = positions[view.character];
  const occupied = [...windows.values()].map(({ win }) => {
    const [x, y] = win.getPosition();
    return { x, y };
  });
  const pos = A.choosePosition(
    saved && isOnScreen(saved) ? saved : null, occupied, screen.getPrimaryDisplay().workArea, SIZE
  );
  const win = new BrowserWindow({
    width: SIZE,
    height: SIZE,
    x: pos.x,
    y: pos.y,
    show: false, // 作業中のウィンドウから入力を奪わないよう、下の showInactive で出す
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
  const item = { win, view, info, drag: null };
  windows.set(key, item);
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.on('did-finish-load', () => {
    send(item);
    win.showInactive();
  });
  // アプリが閉じるときは destroy を使うので、close が来るのは利用者が閉じたとき（Alt+F4 など）
  win.on('close', () => {
    if (!quitting) app.quit();
  });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
}

function render(avatars) {
  if (quitting) return;
  const before = assigned;
  assigned = A.assignCharacters(before, avatars);
  const wanted = avatars.map((a) => ({
    key: a.key, info: a, view: { character: assigned.get(a.key).character, state: a.state },
  }));
  if (wanted.length === 0) wanted.push({ key: SLEEP, info: null, view: { character: SLEEP, state: 'idle' } });

  // 同じセッションの key が変わっただけなら、ウィンドウを引き継ぐ
  const keys = new Set(wanted.map((w) => w.key));
  for (const w of wanted) {
    if (windows.has(w.key) || !w.info) continue;
    for (const [k, item] of windows) {
      if (!keys.has(k) && item.info && item.info.sessionId === w.info.sessionId) {
        windows.delete(k);
        windows.set(w.key, item);
        break;
      }
    }
  }

  // 先に要らないものを一覧から外し（空いた場所を使えるように）、新しいものを開いてから閉じる
  // （ウィンドウが 0 個になる瞬間があると、アプリが終わるため）
  const closing = [];
  for (const [k, item] of windows) {
    if (keys.has(k)) continue;
    windows.delete(k);
    item.key = k;
    closing.push(item);
  }
  try {
    for (const w of wanted) {
      const item = windows.get(w.key);
      if (!item) {
        openWindow(w.key, w.view, w.info);
        continue;
      }
      const changed = item.view.character !== w.view.character || item.view.state !== w.view.state;
      item.view = w.view;
      item.info = w.info;
      if (changed) send(item);
    }
  } catch (e) {
    // 開けなかったものは、受け口が次の読みでもう一度試す。それまで、閉じる予定のものを残す
    closing.forEach((item) => windows.set(item.key, item));
    throw e;
  }
  for (const item of closing) item.win.destroy();
}

function changeCharacter(key, character) {
  for (const k of A.swapCharacter(assigned, key, character)) {
    const item = windows.get(k);
    if (!item) continue;
    item.view = { ...item.view, character: assigned.get(k).character };
    rememberPosition(item); // 位置は変えず、新しいキャラクターの位置として覚える
    send(item);
  }
  savePositions();
}

// ---- メニュー

function showMenu(item) {
  const key = [...windows].find(([, v]) => v === item)[0];
  const items = [];
  if (!item.info) {
    items.push({ label: '動いている Claude Code はありません', enabled: false });
  } else {
    const d = item.info.startedAt == null ? null : new Date(item.info.startedAt);
    const hhmm = d ? `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` : '--:--';
    items.push(
      { label: `${STATE_LABEL[item.info.state]}  起動 ${hhmm}  ID ${item.info.sessionId.slice(0, 8)}`, enabled: false },
      { type: 'separator' },
      { label: `キャラクター（今は${A.labelOf(item.view.character)}）`, enabled: false }
    );
    const used = new Set([...assigned.values()].map((v) => v.character));
    for (const c of A.CHARACTERS) {
      const mine = c.id === item.view.character;
      items.push({
        label: !mine && used.has(c.id) ? `${c.label}（使用中。交換する）` : c.label,
        type: 'checkbox',
        checked: mine,
        click: () => changeCharacter(key, c.id),
      });
    }
  }
  items.push({ type: 'separator' }, { label: '終了（すべてのアバターを閉じる）', click: () => app.quit() });
  Menu.buildFromTemplate(items).popup({ window: item.win });
}

// ---- 画面からの連絡（自分が開いたウィンドウからのものだけを受ける）

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
function on(channel, fn) {
  ipcMain.on(channel, (event, ...args) => {
    for (const item of windows.values()) {
      if (!item.win.isDestroyed() && event.sender === item.win.webContents) return fn(item, ...args);
    }
  });
}
on('avatar:set-ignore-mouse', (item, v) => {
  if (typeof v === 'boolean') item.win.setIgnoreMouseEvents(v, { forward: true });
});
on('avatar:drag-start', (item, x, y) => {
  if (!isNum(x) || !isNum(y)) return;
  const [wx, wy] = item.win.getPosition();
  item.drag = { px: x, py: y, wx, wy };
});
on('avatar:drag-move', (item, x, y) => {
  if (!item.drag || !isNum(x) || !isNum(y)) return;
  item.win.setBounds({
    x: Math.round(item.drag.wx + (x - item.drag.px)),
    y: Math.round(item.drag.wy + (y - item.drag.py)),
    width: SIZE,
    height: SIZE,
  });
});
on('avatar:drag-end', (item) => {
  item.drag = null;
  rememberPosition(item);
  savePositions();
});
on('avatar:show-menu', (item) => showMenu(item));

// ---- 起動と終了

// 2 つめの起動は、位置の保存先が重なるので、何もせずに終わる
if (!app.requestSingleInstanceLock()) {
  console.log('[avatar] すでに起動しています');
  app.quit();
} else {
  app.whenReady().then(() => {
    console.log(`[avatar] 状態のフォルダ: ${config.STATE_DIR}`);
    positions = loadPositions();
    const checker = createProcessChecker();
    reader = createStateReader({
      dir: config.STATE_DIR,
      intervalMs: config.POLL_INTERVAL_MS,
      doneToIdleMs: config.DONE_TO_IDLE_MS,
      staleMs: config.STALE_MS,
      graceMs: config.NO_PROC_GRACE_MS,
      deadCleanupMs: config.DEAD_CLEANUP_MS,
      newSessionMs: config.NEW_SESSION_MS,
      checkProcess: checker.check,
      onAvatars: render,
    });
    reader.start();
  });
}

app.on('before-quit', () => {
  quitting = true;
  if (reader) reader.stop();
});
app.on('window-all-closed', () => app.quit());
