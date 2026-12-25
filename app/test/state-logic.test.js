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
test('findStale: 境界', () => {
  const f = [{ name: 'a', mtimeMs: 0 }, { name: 'b', mtimeMs: 100 }];
  assert.deepEqual(L.findStale(f, 100, 100), ['a']);
  assert.deepEqual(L.findStale(f, 99, 100), []);
});
test('parseProcText', () => {
  const p = (o) => L.parseProcText(JSON.stringify({ pid: 12, process_started: 1000, session_started: 2000, ...o }));
  assert.deepEqual(p({}), { pid: 12, processStarted: 1000, sessionStarted: 2000 });
  for (const bad of [{ pid: 0 }, { pid: -1 }, { pid: '12' }, { pid: 1.5 }, { process_started: null }, { session_started: 'x' }]) {
    assert.equal(p(bad), null);
  }
  for (const text of ['', 'null', '[]', '{oops']) assert.equal(L.parseProcText(text), null);
});

const E = (sessionId, state, time = 0) => ({ sessionId, state, time, resumed: false });
const P = (sessionId, pid, sessionStarted, alive = true) => ({ sessionId, pid, processStarted: pid * 10, sessionStarted, alive });
const build = (o) => L.buildAvatars({ entries: [], nowMs: 100000, doneToIdleMs: 60000, graceMs: 5000, ...o });

test('buildAvatars: 動いているプロセスの数だけ、起動の早い順に出す', () => {
  const got = build({
    entries: [E('a', 'tool'), E('b', 'waiting'), E('dead', 'thinking')],
    procs: [P('b', 2, 50), P('a', 1, 60), P('dead', 3, 70, false)],
  });
  assert.deepEqual(got, [
    { key: 'p1-10', sessionId: 'a', state: 'tool', startedAt: 10 },
    { key: 'p2-20', sessionId: 'b', state: 'waiting', startedAt: 20 },
  ]);
  assert.deepEqual(build({}), []);
});
test('buildAvatars: 同じプロセスの古いセッションは出さず、key は変わらない', () => {
  const entries = [E('old', 'thinking'), E('new', 'tool')];
  const before = build({ entries: [entries[0]], procs: [P('old', 1, 50)] });
  const after = build({ entries, procs: [P('old', 1, 50), P('new', 1, 60)] });
  assert.equal(after.length, 1);
  assert.equal(after[0].sessionId, 'new');
  assert.equal(after[0].state, 'tool');
  assert.equal(after[0].key, before[0].key);
});
test('buildAvatars: 動いていて状態のファイルが無ければ待機、完了は時間で待機', () => {
  assert.equal(build({ procs: [P('a', 1, 50)] })[0].state, 'idle');
  assert.equal(build({ entries: [E('a', 'done', 0)], procs: [P('a', 1, 50)] })[0].state, 'idle');
  assert.equal(build({ entries: [E('a', 'done', 50000)], procs: [P('a', 1, 50)] })[0].state, 'done');
});
test('buildAvatars: プロセスの記録が無いものは、猶予のあとに出す', () => {
  const entries = [E('a', 'tool', 99999)];
  assert.deepEqual(build({ entries, startedMap: { a: 95001 } }), []);
  assert.deepEqual(build({ entries, startedMap: { a: 95000 } }), [{ key: 'sa', sessionId: 'a', state: 'tool', startedAt: 95000 }]);
  assert.deepEqual(build({ entries }), []); // 印も無ければ、書いた時刻で数える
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
