'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const A = require('../src/avatar-logic');
const { STATES } = require('../src/state-logic');

const av = (...keys) => keys.map((key) => ({ key, sessionId: 'sid-' + key }));
const chars = (m) => [...m.values()].map((v) => v.character);

test('4 体までは被らず、5 体目からは黒子', () => {
  const m = A.assignCharacters(new Map(), av('1', '2', '3', '4', '5', '6'));
  assert.deepEqual(chars(m), ['neko', 'usagi', 'kuma', 'robo', 'kuroko', 'kuroko']);
});
test('続いているものは変わらず、空いたキャラクターは次の新しいものに使う', () => {
  let m = A.assignCharacters(new Map(), av('1', '2', '3', '4', '5'));
  m = A.assignCharacters(m, av('1', '3', '4', '5'));
  assert.deepEqual(chars(m), ['neko', 'kuma', 'robo', 'kuroko']);
  m = A.assignCharacters(m, av('new', '1', '3', '4', '5'));
  assert.equal(m.get('new').character, 'usagi');
  assert.equal(m.get('5').character, 'kuroko');
});
test('同じセッションの key が変わっても、キャラクターを引き継ぐ', () => {
  const m = A.assignCharacters(new Map(), [{ key: 'x', sessionId: 'x' }, { key: 'sfoo', sessionId: 'foo' }]);
  const n = A.assignCharacters(m, [{ key: 'p1-1', sessionId: 'foo' }]);
  assert.equal(n.get('p1-1').character, 'usagi');
});
test('入れ替え: 空いていれば替え、使用中なら交換する（黒子とも）', () => {
  const m = A.assignCharacters(new Map(), av('1', '2'));
  assert.deepEqual(A.swapCharacter(m, '1', 'robo'), ['1']);
  assert.deepEqual(A.swapCharacter(m, '1', 'usagi'), ['1', '2']);
  assert.deepEqual(chars(m), ['usagi', 'robo']);
  assert.deepEqual(A.swapCharacter(m, '1', 'usagi'), []);
  assert.deepEqual(A.swapCharacter(m, '1', 'kuroko'), []);
  assert.deepEqual(A.swapCharacter(m, 'gone', 'neko'), []);
  const n = A.assignCharacters(new Map(), av('1', '2', '3', '4', '5'));
  A.swapCharacter(n, '5', 'neko');
  assert.equal(n.get('5').character, 'neko');
  assert.equal(n.get('1').character, 'kuroko');
});
test('置き場所: 覚えた位置が空いていれば使い、埋まっていれば重ならない所へ', () => {
  const area = { x: 0, y: 0, width: 600, height: 400 };
  const base = { x: 416, y: 216 };
  assert.deepEqual(A.choosePosition({ x: 5, y: 6 }, [], area, 160), { x: 5, y: 6 });
  assert.deepEqual(A.choosePosition(null, [], area, 160), base);
  assert.deepEqual(A.choosePosition(base, [base], area, 160), { x: 248, y: 216 });
  // 既定の位置から半分ほどずれているだけのときも、重ならない所へ
  const near = { x: base.x - 90, y: base.y };
  const p = A.choosePosition(null, [near], area, 160);
  assert.ok(Math.abs(p.x - near.x) >= 160 || Math.abs(p.y - near.y) >= 160);
  // 覚えた位置の少しの重なりは残す
  assert.deepEqual(A.choosePosition(base, [near], area, 160), base);
  const placed = [];
  for (let i = 0; i < 6; i++) placed.push(A.choosePosition(null, placed, area, 160));
  assert.equal(new Set(placed.map((p) => `${p.x},${p.y}`)).size, 6);
  assert.deepEqual(A.choosePosition(null, placed, area, 160), base); // 全部埋まったら既定の位置
});
test('保存した位置: 前の版の形を引き継ぎ、壊れたものは捨てる', () => {
  assert.deepEqual(A.parsePositions('{"x":1.4,"y":2}'), { neko: { x: 1, y: 2 } });
  assert.deepEqual(A.parsePositions('{"positions":{"kuma":{"x":3,"y":4},"kuroko":{"x":"a","y":1},"other":{"x":1,"y":1}}}'), { kuma: { x: 3, y: 4 } });
  for (const t of ['', 'null', '[]', '{oops', '{"positions":null}']) assert.deepEqual(A.parsePositions(t), {});
});
test('すべてのキャラクターと状態の絵がある', () => {
  const faces = path.join(__dirname, '..', 'renderer', 'faces');
  for (const c of [...A.CHARACTERS, A.EXTRA]) for (const s of STATES) assert.ok(fs.existsSync(path.join(faces, c.id, `${s}.svg`)), `${c.id}/${s}`);
  assert.ok(fs.existsSync(path.join(faces, 'sleep.svg')));
});
test('すべてのキャラクターに、当たり判定の形がある', () => {
  const css = fs.readFileSync(path.join(__dirname, '..', 'renderer', 'style.css'), 'utf8');
  for (const id of [...A.CHARACTERS.map((c) => c.id), A.EXTRA.id, 'sleep']) {
    assert.match(css, new RegExp(`#hit\\[data-character="${id}"\\] \\{\\s*clip-path:`), id);
  }
});
