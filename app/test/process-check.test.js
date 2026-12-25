'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createProcessChecker, pidInUse, queryStart } = require('../src/process-check');

const settle = () => new Promise((r) => setImmediate(r));
const P = { pid: 5, processStarted: 100000 };

test('番号が使われていなければ終わっている。使い回されても戻らない', () => {
  let used = false;
  const c = createProcessChecker({ inUse: () => used, query: async () => 100000 });
  assert.equal(c.isAlive(P), false);
  used = true;
  assert.equal(c.isAlive(P), false);
});
test('開始時刻が合えば動いている。調べるのは 1 回だけ', async () => {
  let n = 0;
  const c = createProcessChecker({ inUse: () => true, query: async () => (n++, 100400) });
  assert.equal(c.isAlive(P), true);
  await settle();
  assert.equal(c.isAlive(P), true);
  assert.equal(c.isAlive(P), true);
  assert.equal(n, 1);
});
test('開始時刻が違う・見つからないなら、終わっている', async () => {
  for (const start of [999999, null]) {
    const c = createProcessChecker({ inUse: () => true, query: async () => start });
    c.isAlive(P);
    await settle();
    assert.equal(c.isAlive(P), false);
  }
});
test('調べられないときは、番号だけで判断する', async () => {
  let used = true;
  const c = createProcessChecker({ inUse: () => used, query: async () => { throw new Error('x'); } });
  c.isAlive(P);
  await settle();
  assert.equal(c.isAlive(P), true);
  used = false;
  assert.equal(c.isAlive(P), false);
});
test('実際のプロセスで、番号と開始時刻を調べられる', { skip: process.platform !== 'win32' }, async () => {
  assert.equal(pidInUse(process.pid), true);
  const start = await queryStart(process.pid);
  assert.ok(Math.abs(start - (Date.now() - process.uptime() * 1000)) < 5000);
});
