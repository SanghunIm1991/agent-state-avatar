'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createStateReader } = require('../src/state-reader');

async function tmpDir() {
  return fs.mkdtemp(path.join(os.tmpdir(), 'avatar-reader-test-'));
}
const mk = (dir, now, extra = {}) =>
  createStateReader({ dir, intervalMs: 1000, doneToIdleMs: 60000, staleMs: 3600000, onSnapshot() {}, now: () => now, ...extra });
const j = (id, state, time) => JSON.stringify({ session_id: id, state, time, resumed: false });

test('1 回の読みでスナップショットができる', async () => {
  const dir = await tmpDir();
  try {
    await fs.writeFile(path.join(dir, 'a.json'), j('a', 'tool', 1000));
    await fs.writeFile(path.join(dir, 'a.started'), '1000\n');
    await fs.writeFile(path.join(dir, 'b.json'), j('b', 'done', 1000));
    await fs.writeFile(path.join(dir, 'b.started'), '900\n');
    await fs.writeFile(path.join(dir, 'c.json'), '{broken');
    const r = mk(dir, 1000 * 1000 + 61000);
    const snap = await r.readOnce();
    assert.equal(snap.sessions.length, 2);
    assert.equal(snap.sessionId, 'b'); // 開始が早い
    assert.equal(snap.state, 'idle'); // done から 60 秒以上
    assert.equal(snap.sessions.find((s) => s.sessionId === 'a').state, 'tool');
    assert.equal(snap.sessions.find((s) => s.sessionId === 'a').startedAt, 1000000);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('古いファイルは消え、関係ない名前は残る', async () => {
  const dir = await tmpDir();
  try {
    const old = new Date(Date.now() - 10 * 3600 * 1000);
    const body = (n) => (n === 'old.started' ? '1\n' : n === 'x.json' ? '{"name":"pkg"}' : n === 'y.started' ? 'abc' : j('old', 'idle', 1));
    for (const n of ['old.json', 'old.started', '.old.json.tmp.abc123', 'keep.txt', 'x.json.bak', 'x.json', 'y.started', '.foo.tmp.1']) {
      await fs.writeFile(path.join(dir, n), body(n));
      await fs.utimes(path.join(dir, n), old, old);
    }
    await fs.writeFile(path.join(dir, 'new.json'), j('new', 'idle', 1));
    const r = mk(dir, Date.now());
    const snap = await r.readOnce();
    const left = (await fs.readdir(dir)).sort();
    assert.deepEqual(left, ['.foo.tmp.1', 'keep.txt', 'new.json', 'x.json', 'x.json.bak', 'y.started']);
    assert.deepEqual(snap.sessions.map((s) => s.sessionId), ['new']);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('フォルダが無くてもエラーにならず、作られない', async () => {
  const dir = path.join(os.tmpdir(), 'avatar-reader-missing-' + process.pid);
  const r = mk(dir, Date.now());
  const snap = await r.readOnce();
  assert.deepEqual(snap, { state: 'idle', sessionId: null, sessions: [] });
  await assert.rejects(fs.stat(dir));
});

test('tick は変化があったときだけ通知し、setPinned で選択が変わる', async () => {
  const dir = await tmpDir();
  try {
    await fs.writeFile(path.join(dir, 'a.json'), j('a', 'idle', 1));
    await fs.writeFile(path.join(dir, 'a.started'), '1\n');
    await fs.writeFile(path.join(dir, 'b.json'), j('b', 'tool', 1));
    await fs.writeFile(path.join(dir, 'b.started'), '2\n');
    const got = [];
    const r = mk(dir, 5000, { onSnapshot: (s) => got.push(s) });
    await r.tick();
    await r.tick();
    assert.equal(got.length, 1);
    assert.equal(got[0].sessionId, 'a');
    r.setPinned('b');
    await new Promise((res) => setTimeout(res, 100));
    assert.equal(got.length, 2);
    assert.equal(got[1].sessionId, 'b');
    assert.equal(got[1].state, 'tool');
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('json が新しければ、古い started は消えない', async () => {
  const dir = await tmpDir();
  try {
    const old = new Date(Date.now() - 10 * 3600 * 1000);
    await fs.writeFile(path.join(dir, 'a.json'), j('a', 'idle', 1));
    await fs.writeFile(path.join(dir, 'a.started'), '1\n');
    await fs.utimes(path.join(dir, 'a.started'), old, old);
    const r = mk(dir, Date.now());
    const snap = await r.readOnce();
    assert.deepEqual((await fs.readdir(dir)).sort(), ['a.json', 'a.started']);
    assert.equal(snap.sessions[0].startedAt, 1000);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});
