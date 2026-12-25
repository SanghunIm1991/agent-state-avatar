'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createProcessChecker, pidInUse, queryStart } = require('../src/process-check');

const settle = () => new Promise((r) => setImmediate(r));
const P = { pid: 5, processStarted: 100000 };

test('番号が使われていなければ終わっている。使い回されても戻らない', () => {
  let used = false;
  const c = createProcessChecker({ inUse: () => used, query: async () => 100000 });
  assert.equal(c.check(P), 'dead');
  used = true;
  assert.equal(c.check(P), 'dead');
});
test('開始時刻が合えば動いている。調べるのは 1 回だけ', async () => {
  let n = 0;
  const c = createProcessChecker({ inUse: () => true, query: async () => (n++, 100400) });
  assert.equal(c.check(P), 'checking');
  await settle();
  assert.equal(c.check(P), 'alive');
  assert.equal(c.check(P), 'alive');
  assert.equal(n, 1);
});
test('開始時刻が違う・見つからないなら、終わっている', async () => {
  for (const start of [999999, null]) {
    const c = createProcessChecker({ inUse: () => true, query: async () => start });
    c.check(P);
    await settle();
    assert.equal(c.check(P), 'dead');
  }
});
test('調べられないときは、番号だけで判断する', async () => {
  let used = true;
  const c = createProcessChecker({ inUse: () => used, query: async () => { throw new Error('x'); } });
  c.check(P);
  await settle();
  assert.equal(c.check(P), 'alive');
  used = false;
  assert.equal(c.check(P), 'dead');
});
test('調べるのは 1 つずつ', async () => {
  let running = 0;
  let most = 0;
  const c = createProcessChecker({
    inUse: () => true,
    query: async () => { most = Math.max(most, ++running); await settle(); running--; return 100000; },
  });
  for (let pid = 1; pid <= 4; pid++) c.check({ pid, processStarted: 100000 });
  for (let i = 0; i < 20; i++) await settle();
  assert.equal(most, 1);
  assert.equal(c.check({ pid: 4, processStarted: 100000 }), 'alive');
});
test('実際のプロセスで、番号と開始時刻を調べられる', { skip: process.platform !== 'win32' }, async () => {
  assert.equal(pidInUse(process.pid), true);
  const start = await queryStart(process.pid);
  assert.ok(Math.abs(start - (Date.now() - process.uptime() * 1000)) < 5000);
});
