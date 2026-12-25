'use strict';
// アバターのキャラクターの割り当てと、置き場所の計算の純粋な関数。

// ほかと被らないように割り当てる 4 体。足すときは、ここと tools/gen-faces.js に足す
const CHARACTERS = [
  { id: 'neko', label: 'ねこ' },
  { id: 'usagi', label: 'うさぎ' },
  { id: 'kuma', label: 'くま' },
  { id: 'robo', label: 'ロボット' },
];
// 4 体が全部使われているときに、共通で割り当てる
const EXTRA = { id: 'kuroko', label: '黒子' };
const isUnique = (id) => CHARACTERS.some((c) => c.id === id);
const labelOf = (id) => (CHARACTERS.find((c) => c.id === id) || EXTRA).label;

// prev: Map(key -> { sessionId, character })。今のアバターの分の Map を新しく返す。
// 続いているものはキャラクターを変えず、新しいものには空いているものを、無ければ黒子を割り当てる
function assignCharacters(prev, avatars) {
  const next = new Map();
  const keys = new Set(avatars.map((a) => a.key));
  for (const a of avatars) {
    let old = prev.get(a.key);
    if (!old) {
      // プロセスの記録が後から書かれて key が変わっただけの、同じセッションなら引き継ぐ
      for (const [k, v] of prev) if (!keys.has(k) && v.sessionId === a.sessionId) old = v;
    }
    if (old) next.set(a.key, { sessionId: a.sessionId, character: old.character });
  }
  for (const a of avatars) {
    if (next.has(a.key)) continue;
    const used = new Set([...next.values()].map((v) => v.character));
    const free = CHARACTERS.find((c) => !used.has(c.id));
    next.set(a.key, { sessionId: a.sessionId, character: (free || EXTRA).id });
  }
  return next;
}

// key のキャラクターを替える。ほかが使っていれば交換する。替わった key の配列を返す
function swapCharacter(map, key, character) {
  const me = map.get(key);
  if (!me || !isUnique(character) || me.character === character) return [];
  const changed = [key];
  for (const [k, v] of map) {
    if (v.character === character) {
      v.character = me.character;
      changed.push(k);
    }
  }
  me.character = character;
  return changed;
}

// 置き場所: 覚えた位置（saved。無ければ null）に出す。そこがほかのアバターと半分以上重なるときと、
// 覚えた位置が無いときは、右下から左へ、次に上の段へ、まったく重ならない所を探す
// （覚えた位置の少しの重なりは、利用者が近づけて置いたものとして残す）
function choosePosition(saved, occupied, area, size, gap = 8) {
  const free = (p, apart) => occupied.every((o) => Math.abs(o.x - p.x) >= apart || Math.abs(o.y - p.y) >= apart);
  if (saved && free(saved, size / 2)) return { x: saved.x, y: saved.y };
  const right = area.x + area.width - size - 24;
  const bottom = area.y + area.height - size - 24;
  for (let y = bottom; y >= area.y; y -= size + gap) {
    for (let x = right; x >= area.x; x -= size + gap) {
      if (free({ x, y }, size)) return { x, y };
    }
  }
  return { x: right, y: bottom };
}

// 保存した位置を読む。前の版の形（{x, y} だけ）は、最初のキャラクターの位置として引き継ぐ
function parsePositions(text) {
  const out = {};
  let o;
  try {
    o = JSON.parse(text);
  } catch {
    return out;
  }
  if (o === null || typeof o !== 'object') return out;
  const ok = (p) => p && Number.isFinite(p.x) && Number.isFinite(p.y);
  const put = (id, p) => {
    out[id] = { x: Math.round(p.x), y: Math.round(p.y) };
  };
  if (ok(o)) put(CHARACTERS[0].id, o);
  for (const id of [...CHARACTERS.map((c) => c.id), EXTRA.id, 'sleep']) {
    if (o.positions && ok(o.positions[id])) put(id, o.positions[id]);
  }
  return out;
}

module.exports = { CHARACTERS, EXTRA, labelOf, assignCharacters, swapCharacter, choosePosition, parsePositions };
