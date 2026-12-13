'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../src/state-logic');

const good = (o = {}) => JSON.stringify({ session_id: 'abc-1', state: 'thinking', time: 100, resumed: false, ...o });

test('parseStateText: 正常', () => {
  assert.deepEqual(L.parseStateText(good()), { sessionId: 'abc-1', state: 'thinking', time: 100000, resumed: false });
  assert.equal(L.parseStateText(good({ resumed: true })).resumed, true);
});
test('parseStateText: 壊れた入力は null', () => {
  assert.equal(L.parseStateText('{oops'), null);
  assert.equal(L.parseStateText(''), null);
  assert.equal(L.parseStateText('null'), null);
  assert.equal(L.parseStateText('[]'), null);
  assert.equal(L.parseStateText(good({ session_id: '../x' })), null);
  assert.equal(L.parseStateText(good({ session_id: 'a'.repeat(129) })), null);
  assert.equal(L.parseStateText(good({ state: 'bogus' })), null);
  assert.equal(L.parseStateText(good({ time: 'x' })), null);
  assert.equal(L.parseStateText('{"session_id":"a","state":"idle","time":1e999}'), null);
});
test('parseStateText: resumed が無ければ false', () => {
  assert.equal(L.parseStateText('{"session_id":"a","state":"idle","time":1}').resumed, false);
});
test('parseStartedText', () => {
  assert.equal(L.parseStartedText('1700000000\n'), 1700000000000);
  assert.equal(L.parseStartedText('abc'), null);
  assert.equal(L.parseStartedText(''), null);
  assert.equal(L.parseStartedText('12 34'), null);
});
test('effectiveState: 完了の 60 秒の境界', () => {
  const e = { state: 'done', time: 1000 };
  assert.equal(L.effectiveState(e, 1000 + 59999, 60000), 'done');
  assert.equal(L.effectiveState(e, 1000 + 60000, 60000), 'idle');
  assert.equal(L.effectiveState({ state: 'failed', time: 0 }, 10 ** 9, 60000), 'failed');
});
test('selectSession', () => {
  const s = [
    { sessionId: 'b', startedAt: 10 },
    { sessionId: 'a', startedAt: 20 },
    { sessionId: 'c', startedAt: 10 },
    { sessionId: 'n', startedAt: null },
  ];
  assert.equal(L.selectSession(s, 'a').sessionId, 'a');
  assert.equal(L.selectSession(s, 'gone').sessionId, 'b'); // pinned が消えた: 最も早い、同じなら辞書順
  assert.equal(L.selectSession(s, null).sessionId, 'b');
  assert.equal(L.selectSession([], null), null);
  assert.equal(L.selectSession([{ sessionId: 'x', startedAt: null }, { sessionId: 'a', startedAt: null }], null).sessionId, 'a');
  assert.equal(L.selectSession([{ sessionId: 'x', startedAt: null }, { sessionId: 'z', startedAt: 5 }], null).sessionId, 'z');
});
test('findStale: 境界', () => {
  const f = [{ name: 'a', mtimeMs: 0 }, { name: 'b', mtimeMs: 100 }];
  assert.deepEqual(L.findStale(f, 100, 100), ['a']);
  assert.deepEqual(L.findStale(f, 99, 100), []);
});
test('buildSnapshot', () => {
  assert.deepEqual(L.buildSnapshot([], {}, null, 0, 60000), { state: 'idle', sessionId: null, sessions: [] });
  const entries = [
    { sessionId: 'a', state: 'done', time: 0, resumed: false },
    { sessionId: 'b', state: 'tool', time: 0, resumed: false },
  ];
  const snap = L.buildSnapshot(entries, { a: 5000, b: 1000 }, null, 60000, 60000);
  assert.equal(snap.sessionId, 'b');
  assert.equal(snap.state, 'tool');
  assert.equal(snap.sessions.find((s) => s.sessionId === 'a').state, 'idle');
  const pinned = L.buildSnapshot(entries, { a: 5000, b: 1000 }, 'a', 60000, 60000);
  assert.equal(pinned.sessionId, 'a');
  assert.equal(pinned.sessions.find((s) => s.sessionId === 'b').startedAt, 1000);
  assert.equal(L.buildSnapshot(entries, {}, null, 0, 60000).sessions[0].startedAt, null);
});
test('findStale: 開始の印は json に合わせて判定する', () => {
  const now = 1000;
  const old = 0;
  const fresh = 999;
  const names = (f) => L.findStale(f, now, 100).sort();
  // 印が古くても json が新しければ残す
  assert.deepEqual(names([{ name: 'a.json', mtimeMs: fresh }, { name: 'a.started', mtimeMs: old }]), []);
  // json が古ければ両方消す
  assert.deepEqual(names([{ name: 'a.json', mtimeMs: old }, { name: 'a.started', mtimeMs: fresh }]), ['a.json', 'a.started']);
  // json が無く印が古ければ消す
  assert.deepEqual(names([{ name: 'a.started', mtimeMs: old }]), ['a.started']);
  // json が無く印が新しければ残す
  assert.deepEqual(names([{ name: 'a.started', mtimeMs: fresh }]), []);
  // 一時ファイルは自身の mtime
  assert.deepEqual(names([{ name: '.a.json.tmp.1', mtimeMs: old }]), ['.a.json.tmp.1']);
});
