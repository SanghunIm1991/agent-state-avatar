'use strict';
// 状態のファイルを読む受け口（状態のフォルダに fs で触るのはここだけ）。
// 一定の間隔でフォルダを読み、前回と中身が変わったときだけ onAvatars を呼ぶ。
// 後で fs.watch に替えるときは、間隔で読む部分（schedule）だけを差し替える。

const fs = require('node:fs/promises');
const path = require('node:path');
const logic = require('./state-logic');

const { JSON_FILE_RE, STARTED_FILE_RE, PROC_FILE_RE, TMP_FILE_RE } = logic;

// checkProcess(proc): 'alive'・'dead'・'checking' を返す。process-check.js のもの（テストでは差し替える）
function createStateReader({
  dir, intervalMs, doneToIdleMs, staleMs, graceMs, deadCleanupMs, newSessionMs, checkProcess, onAvatars,
  now = Date.now, logError = console.error,
}) {
  let timer = null;
  let last = null;
  let busy = false;
  let waiting = false; // 確認が済むまで出さずにいるものがあるか
  let lastError = null;

  async function readText(file) {
    try {
      return await fs.readFile(path.join(dir, file), 'utf8');
    } catch {
      return null;
    }
  }

  // 1 回の読み。アバターの配列を返す（フォルダが無ければ空）
  async function readOnce() {
    const nowMs = now();
    let names;
    try {
      names = await fs.readdir(dir);
    } catch {
      return [];
    }

    // 決まった形の名前のものだけを扱う
    const files = [];
    for (const name of names) {
      if (![JSON_FILE_RE, STARTED_FILE_RE, PROC_FILE_RE, TMP_FILE_RE].some((re) => re.test(name))) continue;
      try {
        const st = await fs.stat(path.join(dir, name));
        if (st.isFile()) files.push({ name, mtimeMs: st.mtimeMs });
      } catch {
        // 読む間に消えた
      }
    }

    // 中身まで確かめて、このアプリのファイルと分かったものだけを own に入れる（消してよいのは own だけ）
    const entries = [];
    const startedMap = {};
    const procs = [];
    const own = new Set();
    waiting = false;
    for (const { name } of files) {
      let m;
      if (TMP_FILE_RE.test(name)) {
        own.add(name); // 書き込みの途中で残ったものは、決まった形の名前だけで判断する
        continue;
      }
      const text = await readText(name);
      if (text == null) continue;
      if ((m = JSON_FILE_RE.exec(name))) {
        const entry = logic.parseStateText(text);
        if (entry && entry.sessionId === m[1]) {
          entries.push(entry);
          own.add(name);
        }
      } else if ((m = STARTED_FILE_RE.exec(name))) {
        const t = logic.parseStartedText(text);
        if (t != null) {
          startedMap[m[1]] = t;
          own.add(name);
        }
      } else if ((m = PROC_FILE_RE.exec(name))) {
        const p = logic.parseProcText(text);
        if (p) {
          // 確認中のものは、始まったばかりなら動いているとみなす。古い記録は、番号が使い回されていることが
          // あるので、確認が済むまで出さない（消しもしない）
          const status = checkProcess(p);
          const held = status === 'checking' && nowMs - p.sessionStarted >= newSessionMs;
          if (held) waiting = true;
          procs.push({ sessionId: m[1], ...p, alive: status !== 'dead' && !held, dead: status === 'dead' });
          own.add(name);
        }
      }
    }

    // 片付け
    // - プロセスの記録があるセッション: 動いていれば何時間でも残す。終わっていれば、最後の書き込みから
    //   deadCleanupMs 待って消す（別のプロセスで再開した直後の、記録を書き直す前のファイルを消さないため）
    // - 記録が無いもの: staleMs のあいだ更新が無ければ消す
    const mtime = new Map(files.map((f) => [f.name, f.mtimeMs]));
    const procIds = new Set(procs.map((p) => p.sessionId));
    const doomed = new Set();
    for (const p of procs) {
      if (!p.dead) continue;
      const mine = ['json', 'started', 'proc'].map((x) => `${p.sessionId}.${x}`).filter((n) => mtime.has(n));
      if (mine.every((n) => nowMs - mtime.get(n) >= deadCleanupMs)) mine.forEach((n) => doomed.add(n));
    }
    const noProc = files.filter(({ name }) => {
      const m = JSON_FILE_RE.exec(name) || STARTED_FILE_RE.exec(name) || PROC_FILE_RE.exec(name);
      return !(m && procIds.has(m[1]));
    });
    for (const name of logic.findStale(noProc, nowMs, staleMs)) doomed.add(name);
    for (const name of doomed) {
      if (!own.has(name)) continue;
      try {
        await fs.unlink(path.join(dir, name));
      } catch {
        // 無視（次の読みでもう一度試す）
      }
    }

    return logic.buildAvatars({
      entries: entries.filter((e) => !doomed.has(`${e.sessionId}.json`)),
      startedMap, procs, nowMs, doneToIdleMs, graceMs,
    });
  }

  async function tick() {
    if (busy) return;
    busy = true;
    try {
      const avatars = await readOnce();
      if (last === null && waiting) return; // 起動の直後は、確認が済んでから初めて知らせる
      const key = JSON.stringify(avatars);
      if (key !== last) {
        onAvatars(avatars); // 失敗したら last を変えず、次の読みでもう一度試す
        last = key;
      }
      lastError = null;
    } catch (e) {
      // 同じ失敗を 0.5 秒ごとに出し続けない
      if (String(e) !== lastError) logError('[avatar] 画面を更新できませんでした:', e);
      lastError = String(e);
    } finally {
      busy = false;
    }
  }

  // 間隔で読む部分（fs.watch に替えるときはここを替える）
  function schedule() {
    timer = setInterval(() => {
      tick().catch(() => {});
    }, intervalMs);
  }
  function unschedule() {
    if (timer) clearInterval(timer);
    timer = null;
  }

  return {
    start() {
      if (timer) return;
      tick().catch(() => {});
      schedule();
    },
    stop() {
      unschedule();
    },
    readOnce,
    tick,
  };
}

module.exports = { createStateReader };
