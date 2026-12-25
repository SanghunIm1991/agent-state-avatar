'use strict';
// main.js を、Electron を模した部品に差し替えて動かす（ウィンドウは開かない）。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Module = require('node:module');
const { EventEmitter } = require('node:events');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'avatar-main-test-'));
test.after(() => fs.rmSync(root, { recursive: true, force: true }));

const open = [];
let zeroMoments = 0;
let quits = 0;
let menu = null;
let failOpen = false;
let locked = true;
class FakeWindow extends EventEmitter {
  constructor(o) {
    super();
    if (failOpen) throw new Error('open');
    Object.assign(this, { o, pos: [o.x, o.y], dead: false, sent: [] });
    this.webContents = Object.assign(new EventEmitter(), { setWindowOpenHandler() {}, send: (_c, v) => this.sent.push(v) });
    open.push(this);
  }
  loadFile() { this.webContents.emit('did-finish-load'); }
  showInactive() {}
  setIgnoreMouseEvents() {}
  getPosition() { return this.pos; }
  setBounds(b) { this.pos = [b.x, b.y]; }
  isDestroyed() { return this.dead; }
  destroy() { this.dead = true; open.splice(open.indexOf(this), 1); if (open.length === 0) zeroMoments++; }
  get view() { return this.sent.at(-1); }
}
const area = { x: 0, y: 0, width: 1920, height: 1040 };
const ipcMain = new EventEmitter();
const app = Object.assign(new EventEmitter(), {
  getPath: () => root, requestSingleInstanceLock: () => locked, whenReady: () => Promise.resolve(), quit: () => { quits++; },
});
const electron = {
  app, ipcMain, BrowserWindow: FakeWindow,
  Menu: { buildFromTemplate: (t) => ({ popup() { menu = t; } }) },
  screen: { getPrimaryDisplay: () => ({ workArea: area }), getDisplayMatching: () => ({ workArea: area }) },
};
let render = null;
const load = Module._load;
Module._load = function (id, ...rest) {
  if (id === 'electron') return electron;
  if (id === './src/state-reader') return { createStateReader: (o) => { render = o.onAvatars; return { start() {}, stop() {} }; } };
  return load.call(this, id, ...rest);
};
require('../main.js');
const firstRender = () => render;

const av = (n, state = 'tool', sessionId = `s${n}`) => ({ key: `p${n}`, sessionId, state, startedAt: n });
const looks = () => open.map((w) => w.view.character);
const from = (w, ch, ...a) => ipcMain.emit(ch, { sender: w.webContents }, ...a);
const saved = () => JSON.parse(fs.readFileSync(path.join(root, 'window-state.json'), 'utf8')).positions;

test('アバターの数に合わせてウィンドウが増減し、0 個になる瞬間が無い', async () => {
  await new Promise((r) => setImmediate(r));
  render([]);
  assert.deepEqual(looks(), ['sleep']);
  render([av(1), av(2), av(3), av(4), av(5), av(6)]);
  assert.deepEqual(looks(), ['neko', 'usagi', 'kuma', 'robo', 'kuroko', 'kuroko']);
  assert.equal(new Set(open.map((w) => w.pos.join())).size, 6);
  render([av(1), av(2, 'waiting')]);
  assert.deepEqual(looks(), ['neko', 'usagi']);
  assert.equal(open[1].view.state, 'waiting');
  render([]);
  assert.deepEqual(looks(), ['sleep']);
  assert.equal(zeroMoments, 0);
  assert.ok(open.every((w) => w.o.show === false));
});
test('ドラッグした位置をキャラクターごとに覚え、次に出すときに使う', () => {
  render([av(1), av(2)]);
  const [a, b] = open;
  const before = [...b.pos];
  from(a, 'avatar:drag-start', 10, 10);
  from(a, 'avatar:drag-move', a.o.x * -1 + 110, 10);
  from(a, 'avatar:drag-end');
  assert.equal(a.pos[0], 100);
  assert.deepEqual(b.pos, before);
  assert.equal(saved().neko.x, 100);
  render([]);
  render([av(7)]);
  assert.equal(open[0].pos[0], 100);
});
test('メニューで交換すると、絵だけが替わり、両方の位置を覚える', () => {
  render([av(7), av(8)]);
  const [a, b] = open;
  const [pa, pb] = [[...a.pos], [...b.pos]];
  from(a, 'avatar:show-menu');
  menu.find((m) => m.label?.startsWith('うさぎ')).click();
  assert.deepEqual(looks(), ['usagi', 'neko']);
  assert.deepEqual([a.pos, b.pos], [pa, pb]);
  assert.deepEqual([saved().usagi.x, saved().neko.x], [pa[0], pb[0]]);
  render([av(7, 'done'), av(8)]);
  assert.deepEqual(looks(), ['usagi', 'neko']); // 状態が変わっても戻らない
});
test('同じセッションの key が変わっても、ウィンドウを作り直さない', () => {
  render([av(9, 'tool', 'same')]);
  const w = open[0];
  render([{ ...av(10, 'done', 'same') }]);
  assert.equal(open.length, 1);
  assert.equal(open[0], w);
  assert.equal(w.view.state, 'done');
});
test('保存した位置が画面の外なら、既定の位置に出す', () => {
  render([av(20)]);
  from(open[0], 'avatar:drag-start', 0, 0);
  from(open[0], 'avatar:drag-move', 9000, 0);
  from(open[0], 'avatar:drag-end');
  render([]);
  render([av(21)]);
  assert.deepEqual(open[0].pos, [1920 - 160 - 24, 1040 - 160 - 24]);
});
test('ウィンドウを開けなかったら、前のものを残し、次に開ければ替わる', () => {
  render([av(30)]);
  failOpen = true;
  assert.throws(() => render([av(31)]));
  assert.equal(open.length, 1);
  failOpen = false;
  render([av(31)]);
  assert.equal(open.length, 1);
  assert.equal(open[0].view.state, 'tool');
  assert.equal(zeroMoments, 0);
});
test('2 つめの起動は、何も開かずに終わる', async () => {
  const [n, q, r] = [open.length, quits, render];
  locked = false;
  delete require.cache[require.resolve('../main.js')];
  require('../main.js');
  await new Promise((res) => setImmediate(res));
  assert.equal(open.length, n);
  assert.equal(quits, q + 1);
  assert.equal(firstRender(), r);
  quits = q;
  Module._load = load;
});
test('知らない送り主の連絡は無視し、利用者がウィンドウを閉じたら終わる', () => {
  menu = null;
  ipcMain.emit('avatar:show-menu', { sender: {} });
  assert.equal(menu, null);
  open[0].emit('close');
  assert.equal(quits, 1);
});
