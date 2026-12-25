'use strict';
// Claude Code のプロセスが動いているかを調べる。
// 番号が使われているかは毎回 Node.js の標準の機能で見る（軽い）。その番号が別のプロセスに使い回されて
// いないかは、初めて見たときに 1 回だけ、Windows の機能で開始時刻を調べて確かめる（約 1 秒かかるため）。

const { execFile } = require('node:child_process');
const path = require('node:path');

const START_TOLERANCE_MS = 1000; // 開始時刻の丸めの差を許す幅

function pidInUse(pid) {
  try {
    process.kill(pid, 0); // 信号 0 は、存在を調べるだけで何も送らない
    return true;
  } catch (e) {
    return e.code === 'EPERM';
  }
}

// 番号の開始時刻（UNIX ミリ秒）を調べる。無ければ null。調べられなければ reject
function queryStart(pid) {
  return new Promise((resolve, reject) => {
    if (process.platform !== 'win32' || !process.env.SYSTEMROOT) return reject(new Error('unsupported'));
    const ps = path.join(process.env.SYSTEMROOT, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    const script =
      `$ErrorActionPreference='Stop'; $p = Get-CimInstance Win32_Process -Filter "ProcessId=${Number(pid)}" -Property CreationDate; ` +
      `if ($p) { ([DateTimeOffset]$p.CreationDate).ToUnixTimeMilliseconds() } else { 'none' }`;
    execFile(ps, ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true, timeout: 20000 }, (err, stdout) => {
      if (err) return reject(err);
      const out = String(stdout).trim();
      if (out === 'none') return resolve(null);
      if (/^\d+$/.test(out)) return resolve(Number(out));
      reject(new Error('unexpected output'));
    });
  });
}

// check(proc) は 'alive'（動いている）・'dead'（終わった）・'checking'（番号は使われているが、確認中）を返す
function createProcessChecker({ inUse = pidInUse, query = queryStart } = {}) {
  const known = new Map(); // "番号-開始時刻" -> 'alive' | 'dead' | 'checking'
  let queue = Promise.resolve(); // 調べるのは 1 つずつ（PowerShell をまとめて起動しないため）

  function check({ pid, processStarted }) {
    const key = `${pid}-${processStarted}`;
    if (known.get(key) === 'dead') return 'dead';
    if (!inUse(pid)) {
      known.set(key, 'dead'); // 一度終わったプロセスは戻らない
      return 'dead';
    }
    if (!known.has(key)) {
      known.set(key, 'checking');
      queue = queue.then(() => query(pid)).then(
        (start) => {
          if (known.get(key) !== 'checking') return;
          known.set(key, start != null && Math.abs(start - processStarted) <= START_TOLERANCE_MS ? 'alive' : 'dead');
        },
        () => {
          if (known.get(key) === 'checking') known.set(key, 'alive'); // 調べられないときは、番号だけで判断する
        }
      );
    }
    return known.get(key);
  }
  return { check };
}

module.exports = { createProcessChecker, pidInUse, queryStart };
