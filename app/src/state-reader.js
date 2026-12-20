'use strict';
// 状態のファイルを読む受け口（fs を使うのはここだけ）。
// 一定の間隔でフォルダを読み、前回と中身が変わったときだけ onSnapshot を呼ぶ。
// 後で fs.watch に替えるときは、間隔で読む部分（schedule）だけを差し替える。

const fs = require('node:fs/promises');
const path = require('node:path');
const logic = require('./state-logic');

const JSON_RE = logic.JSON_FILE_RE;
const STARTED_RE = logic.STARTED_FILE_RE;
const TMP_RE = logic.TMP_FILE_RE;

function createStateReader({ dir, intervalMs, doneToIdleMs, staleMs, onSnapshot, now = Date.now }) {
  let pinned = null;
  let timer = null;
  let last = null;
  let busy = false;

  async function readText(file) {
    try {
      return await fs.readFile(path.join(dir, file), 'utf8');
    } catch {
      return null;
    }
  }

  // 1 回の読み。スナップショットを返す（フォルダが無ければ空のスナップショット）
  async function readOnce() {
    const nowMs = now();
    let names;
    try {
      names = await fs.readdir(dir);
    } catch {
      return logic.buildSnapshot([], {}, pinned, nowMs, doneToIdleMs);
    }

    // 古いファイルを消す（フォルダ直下の、決まった形の名前のものだけ）
    const files = [];
    for (const name of names) {
      if (!(JSON_RE.test(name) || STARTED_RE.test(name) || TMP_RE.test(name))) continue;
      try {
        const st = await fs.stat(path.join(dir, name));
        if (st.isFile()) files.push({ name, mtimeMs: st.mtimeMs });
      } catch {
        // 読む間に消えた
      }
    }
    // 消すのは、古いもののうち、中身も確かめて、このアプリのファイルと分かったもの。
    // 書き込みの途中で残った一時ファイルは、決まった形の名前だけで判断する
    const stale = new Set();
    for (const name of logic.findStale(files, nowMs, staleMs)) {
      let ok = false;
      let m;
      if (TMP_RE.test(name)) {
        ok = true;
      } else if ((m = JSON_RE.exec(name))) {
        const text = await readText(name);
        const entry = text == null ? null : logic.parseStateText(text);
        ok = entry !== null && entry.sessionId === m[1];
      } else if (STARTED_RE.test(name)) {
        const text = await readText(name);
        ok = text != null && logic.parseStartedText(text) !== null;
      }
      if (!ok) continue;
      try {
        await fs.unlink(path.join(dir, name));
        stale.add(name);
      } catch {
        // 無視
      }
    }

    const entries = [];
    const startedMap = {};
    for (const { name } of files) {
      if (stale.has(name)) continue;
      let m = JSON_RE.exec(name);
      if (m) {
        const text = await readText(name);
        const entry = text == null ? null : logic.parseStateText(text);
        if (entry && entry.sessionId === m[1]) entries.push(entry);
        continue;
      }
      m = STARTED_RE.exec(name);
      if (m) {
        const text = await readText(name);
        const t = text == null ? null : logic.parseStartedText(text);
        if (t != null) startedMap[m[1]] = t;
      }
    }
    return logic.buildSnapshot(entries, startedMap, pinned, nowMs, doneToIdleMs);
  }

  async function tick() {
    if (busy) return;
    busy = true;
    try {
      const snap = await readOnce();
      const key = JSON.stringify(snap);
      if (key !== last) {
        last = key;
        onSnapshot(snap);
      }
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
    setPinned(id) {
      pinned = id == null ? null : id;
      last = null; // 次の読みで必ず送る
      tick().catch(() => {});
    },
    readOnce,
    tick,
  };
}

module.exports = { createStateReader };
