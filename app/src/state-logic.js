'use strict';
// 状態の解釈と選択の純粋な関数（fs を使わない。単体テストの対象）。

const SESSION_ID_RE = /^[A-Za-z0-9_-]{1,128}$/;
const STATES = ['idle', 'thinking', 'tool', 'waiting', 'done', 'failed'];

function parseStateText(text) {
  let obj;
  try {
    obj = JSON.parse(text);
  } catch {
    return null;
  }
  if (obj === null || typeof obj !== 'object' || Array.isArray(obj)) return null;
  if (typeof obj.session_id !== 'string' || !SESSION_ID_RE.test(obj.session_id)) return null;
  if (!STATES.includes(obj.state)) return null;
  if (typeof obj.time !== 'number' || !Number.isFinite(obj.time)) return null;
  return {
    sessionId: obj.session_id,
    state: obj.state,
    time: obj.time * 1000,
    resumed: obj.resumed === true,
  };
}

function parseStartedText(text) {
  if (typeof text !== 'string') return null;
  const m = /^\s*(\d+)\s*$/.exec(text);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) ? n * 1000 : null;
}

function effectiveState(entry, nowMs, doneToIdleMs) {
  if (entry.state === 'done' && nowMs - entry.time >= doneToIdleMs) return 'idle';
  return entry.state;
}

// .proc の中身（フックが SessionStart で書く）。形が違えば null
function parseProcText(text) {
  let o;
  try {
    o = JSON.parse(text);
  } catch {
    return null;
  }
  if (o === null || typeof o !== 'object') return null;
  if (!Number.isInteger(o.pid) || o.pid <= 0 || o.pid > 0xffffffff) return null;
  if (!Number.isInteger(o.process_started) || !Number.isInteger(o.session_started)) return null;
  return { pid: o.pid, processStarted: o.process_started, sessionStarted: o.session_started };
}

const JSON_FILE_RE = /^([A-Za-z0-9_-]{1,128})\.json$/;
const STARTED_FILE_RE = /^([A-Za-z0-9_-]{1,128})\.started$/;
const PROC_FILE_RE = /^([A-Za-z0-9_-]{1,128})\.proc$/;
const TMP_FILE_RE = /^\.[A-Za-z0-9_-]{1,128}\.(?:json|proc)\.tmp\.[A-Za-z0-9]{6,}$/;

// 古いファイルの名前の配列。<id>.started は、同じ id の json があれば json と一緒に判定する
// （開始の印は作成後に更新されないため、自身の mtime では生きたセッションの印が消える）
function findStale(files, nowMs, staleMs) {
  const isOld = (f) => nowMs - f.mtimeMs >= staleMs;
  const jsonByName = new Map();
  for (const f of files) if (JSON_FILE_RE.test(f.name)) jsonByName.set(f.name, f);
  return files
    .filter((f) => {
      const m = STARTED_FILE_RE.exec(f.name);
      if (m) {
        const j = jsonByName.get(m[1] + '.json');
        return j ? isOld(j) : isOld(f);
      }
      return isOld(f);
    })
    .map((f) => f.name);
}

// 表示するアバターの配列を作る。1 つのプロセスに 1 体。
// entries: parseStateText の結果の配列、startedMap: sessionId -> ms、
// procs: [{ sessionId, pid, processStarted, sessionStarted, alive }]
// - プロセスの記録があるもの: 動いているプロセスごとに、最後に SessionStart が動いたセッションの状態を出す。
//   状態のファイルが無い間（/clear の直後など）は待機にする
// - 記録が無いもの（調べられなかった・更新の前から動いている）: 状態のファイルがあれば出す。
//   始まった直後は、記録がこれから書かれるかもしれないので graceMs だけ待つ
function buildAvatars({ entries, startedMap = {}, procs = [], nowMs, doneToIdleMs, graceMs }) {
  const entryById = new Map(entries.map((e) => [e.sessionId, e]));
  const hasProc = new Set(procs.map((p) => p.sessionId));
  const latest = new Map();
  for (const p of procs) {
    if (!p.alive) continue;
    const key = `p${p.pid}-${p.processStarted}`;
    const cur = latest.get(key);
    if (!cur || p.sessionStarted > cur.sessionStarted) latest.set(key, p);
  }
  const out = [];
  for (const [key, p] of latest) {
    const e = entryById.get(p.sessionId);
    out.push({
      key,
      sessionId: p.sessionId,
      state: e ? effectiveState(e, nowMs, doneToIdleMs) : 'idle',
      startedAt: p.processStarted,
    });
  }
  for (const e of entries) {
    if (hasProc.has(e.sessionId)) continue;
    const startedAt = startedMap[e.sessionId] != null ? startedMap[e.sessionId] : null;
    if (nowMs - (startedAt != null ? startedAt : e.time) < graceMs) continue;
    out.push({
      key: `s${e.sessionId}`,
      sessionId: e.sessionId,
      state: effectiveState(e, nowMs, doneToIdleMs),
      startedAt,
    });
  }
  const t = (a) => (a.startedAt == null ? Infinity : a.startedAt);
  return out.sort((a, b) => (t(a) === t(b) ? (a.key < b.key ? -1 : 1) : t(a) - t(b)));
}

module.exports = {
  JSON_FILE_RE,
  STARTED_FILE_RE,
  PROC_FILE_RE,
  TMP_FILE_RE,
  SESSION_ID_RE,
  STATES,
  parseStateText,
  parseStartedText,
  parseProcText,
  effectiveState,
  findStale,
  buildAvatars,
};
