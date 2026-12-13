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

function selectSession(sessions, pinnedId) {
  if (!sessions || sessions.length === 0) return null;
  if (pinnedId != null) {
    const pinned = sessions.find((s) => s.sessionId === pinnedId);
    if (pinned) return pinned;
  }
  const sorted = [...sessions].sort((a, b) => {
    const an = a.startedAt == null;
    const bn = b.startedAt == null;
    if (an !== bn) return an ? 1 : -1;
    if (!an && a.startedAt !== b.startedAt) return a.startedAt - b.startedAt;
    return a.sessionId < b.sessionId ? -1 : a.sessionId > b.sessionId ? 1 : 0;
  });
  return sorted[0];
}

const JSON_FILE_RE = /^([A-Za-z0-9_-]{1,128})\.json$/;
const STARTED_FILE_RE = /^([A-Za-z0-9_-]{1,128})\.started$/;
const TMP_FILE_RE = /^\.[A-Za-z0-9_-]{1,128}\.json\.tmp\.[A-Za-z0-9]{6,}$/;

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

// entries: parseStateText の結果の配列、startedMap: sessionId -> ms（無ければ undefined）
function buildSnapshot(entries, startedMap, pinnedId, nowMs, doneToIdleMs) {
  const sessions = entries.map((e) => ({
    sessionId: e.sessionId,
    state: effectiveState(e, nowMs, doneToIdleMs),
    startedAt: startedMap && startedMap[e.sessionId] != null ? startedMap[e.sessionId] : null,
  }));
  sessions.sort((a, b) => (a.sessionId < b.sessionId ? -1 : a.sessionId > b.sessionId ? 1 : 0));
  const chosen = selectSession(sessions, pinnedId);
  return {
    state: chosen ? chosen.state : 'idle',
    sessionId: chosen ? chosen.sessionId : null,
    sessions,
  };
}

module.exports = {
  JSON_FILE_RE,
  STARTED_FILE_RE,
  TMP_FILE_RE,
  SESSION_ID_RE,
  STATES,
  parseStateText,
  parseStartedText,
  effectiveState,
  selectSession,
  findStale,
  buildSnapshot,
};
