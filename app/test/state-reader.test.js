'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createStateReader } = require('../src/state-reader');

const HOUR = 3600 * 1000;
const j = (id, state, time = 1) => JSON.stringify({ session_id: id, state, time, resumed: false });
const pr = (pid, session = Date.now()) => JSON.stringify({ pid, process_started: 1000, session_started: session });

// 一時フォルダに files を置き、ageMs だけ古くして、fn に渡す。終わったら消す
async function withDir(files, fn) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'avatar-reader-test-'));
  const put = async (name, body, ageMs = 0) => {
    await fs.writeFile(path.join(dir, name), body);
    const t = new Date(Date.now() - ageMs);
    await fs.utimes(path.join(dir, name), t, t);
  };
  const got = [];
  const ctl = { fail: false, checked: false, errors: 0 };
  const reader = createStateReader({
    dir, intervalMs: 1000, doneToIdleMs: 60000, staleMs: 12 * HOUR, graceMs: 5000, deadCleanupMs: 60000,
    newSessionMs: 60000,
    // テストの約束: 100 以上は終わったプロセス、50 は確認中
    checkProcess: ({ pid }) => (pid >= 100 ? 'dead' : pid === 50 && !ctl.checked ? 'checking' : 'alive'),
    onAvatars: (a) => { if (ctl.fail) throw new Error('x'); got.push(a); },
    logError: () => { ctl.errors++; },
  });
  try {
    for (const [name, body, age] of files) await put(name, body, age);
    await fn({ reader, put, got, ctl, ls: async () => (await fs.readdir(dir)).sort() });
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}
const ids = (avatars) => avatars.map((a) => a.sessionId);

test('動いているプロセスのセッションだけを出す', () =>
  withDir([['a.json', j('a', 'tool')], ['a.proc', pr(1)], ['b.json', j('b', 'thinking')], ['b.proc', pr(200)], ['c.json', '{broken']],
    async ({ reader }) => assert.deepEqual((await reader.readOnce()).map((a) => [a.sessionId, a.state]), [['a', 'tool']])));

test('動いているセッションは、12 時間を超えて更新が無くても残る', () =>
  withDir([['a.json', j('a', 'idle'), 48 * HOUR], ['a.started', '1', 48 * HOUR], ['a.proc', pr(1), 48 * HOUR]],
    async ({ reader, ls }) => {
      assert.deepEqual(ids(await reader.readOnce()), ['a']);
      assert.deepEqual(await ls(), ['a.json', 'a.proc', 'a.started']);
    }));

test('終わった後に状態のファイルが作り直されても出さず、しばらくして全部消す', () =>
  withDir([['a.proc', pr(200), 2 * HOUR], ['a.json', j('a', 'thinking'), 0], ['a.started', '1', 0]],
    async ({ reader, put, ls }) => {
      assert.deepEqual(await reader.readOnce(), []);
      assert.deepEqual(await ls(), ['a.json', 'a.proc', 'a.started']); // 書かれた直後は残す
      await put('a.json', j('a', 'thinking'), 61000);
      await put('a.started', '1', 61000);
      assert.deepEqual(await reader.readOnce(), []);
      assert.deepEqual(await ls(), []);
    }));

test('終わったプロセスのセッションを別のプロセスで再開しても、状態は消えない', () =>
  withDir([['a.proc', pr(200), HOUR], ['a.json', j('a', 'idle'), 0], ['a.started', '1', HOUR]],
    async ({ reader, put, ls }) => {
      assert.deepEqual(await reader.readOnce(), []);
      await put('a.proc', pr(2)); // フックが記録を書き直した
      assert.deepEqual(ids(await reader.readOnce()), ['a']);
      assert.deepEqual(await ls(), ['a.json', 'a.proc', 'a.started']);
    }));

test('記録の無い古いファイルは消え、関係ない名前と中身は残る', () => {
  const old = 13 * HOUR;
  return withDir([
    ['old.json', j('old', 'idle'), old], ['old.started', '1\n', old], ['.old.json.tmp.abc123', '', old], ['.old.proc.tmp.abc123', '', old],
    ['keep.txt', 'x', old], ['x.json.bak', 'x', old], ['x.json', '{"name":"pkg"}', old], ['y.started', 'abc', old],
    ['z.proc', 'abc', old], ['.foo.tmp.1', 'x', old], ['new.json', j('new', 'idle')],
  ], async ({ reader, ls }) => {
    assert.deepEqual(ids(await reader.readOnce()), ['new']);
    assert.deepEqual(await ls(), ['.foo.tmp.1', 'keep.txt', 'new.json', 'x.json', 'x.json.bak', 'y.started', 'z.proc']);
  });
});

test('json が新しければ、古い started は消えない', () =>
  withDir([['a.json', j('a', 'idle')], ['a.started', '1\n', 13 * HOUR]], async ({ reader, ls }) => {
    assert.equal((await reader.readOnce())[0].startedAt, 1000);
    assert.deepEqual(await ls(), ['a.json', 'a.started']);
  }));

test('フォルダが無くてもエラーにならず、作られない', async () => {
  const dir = path.join(os.tmpdir(), 'avatar-reader-missing-' + process.pid);
  const r = createStateReader({ dir, checkProcess: () => 'alive' });
  assert.deepEqual(await r.readOnce(), []);
  await assert.rejects(fs.stat(dir));
});

test('tick は最初と、変化があったときだけ知らせる', () =>
  withDir([], async ({ reader, put, got }) => {
    await reader.tick();
    await reader.tick();
    assert.deepEqual(got, [[]]); // 0 個でも、最初の 1 回は知らせる（眠った顔を出すため）
    await put('a.json', j('a', 'tool'));
    await put('a.proc', pr(1));
    await reader.tick();
    await reader.tick();
    assert.equal(got.length, 2);
    assert.equal(got[1][0].state, 'tool');
  }));

test('確認中のもの: 始まったばかりなら出し、古い記録は確認が済むまで知らせず、消しもしない', () =>
  withDir([['a.json', j('a', 'tool'), HOUR], ['a.proc', pr(50, Date.now() - HOUR), HOUR]], async ({ reader, put, got, ctl, ls }) => {
    await reader.tick();
    assert.deepEqual(got, []);
    assert.deepEqual(await ls(), ['a.json', 'a.proc']);
    ctl.checked = true;
    await reader.tick();
    assert.deepEqual(got.map(ids), [['a']]);
    ctl.checked = false;
    await put('a.proc', pr(50));
    assert.deepEqual(ids(await reader.readOnce()), ['a']);
  }));

test('画面の更新に失敗したら、次の読みでもう一度試す。同じ失敗は 1 回だけ出す', () =>
  withDir([], async ({ reader, got, ctl }) => {
    ctl.fail = true;
    await reader.tick();
    await reader.tick();
    assert.equal(ctl.errors, 1);
    ctl.fail = false;
    await reader.tick();
    assert.deepEqual(got, [[]]);
  }));
