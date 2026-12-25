'use strict';
// 仮の値と設定を 1 か所にまとめる。

const os = require('node:os');
const path = require('node:path');

module.exports = {
  // 仮（根拠なし）2026-12-13 決定。docs/provisional_values.md を参照
  POLL_INTERVAL_MS: 500,
  // 仮（根拠なし）2026-12-13 決定。docs/provisional_values.md を参照
  DONE_TO_IDLE_MS: 60000,
  // 仮（根拠なし）2026-12-13 決定。docs/provisional_values.md を参照
  STALE_MS: 12 * 60 * 60 * 1000,
  // 仮（根拠なし）2026-12-25 決定。docs/provisional_values.md を参照
  NO_PROC_GRACE_MS: 5000,
  // 仮（根拠なし）2026-12-25 決定。docs/provisional_values.md を参照
  DEAD_CLEANUP_MS: 60000,

  // 仮（根拠なし）2026-12-25 決定。docs/provisional_values.md を参照
  NEW_SESSION_MS: 60000,

  // フックが書くフォルダ（フックの AGENT_AVATAR_STATE_DIR と同じ場所）。
  // AGENT_AVATAR_STATE_DIR には、このアバター専用のフォルダを指す（ホームや作業フォルダなど、
  // ほかのファイルがあるフォルダを指さない）。アプリは、古い状態のファイルをこのフォルダから消すため。
  STATE_DIR:
    process.env.AGENT_AVATAR_STATE_DIR || path.join(os.tmpdir(), 'agent-state-avatar'),

  // アバター 1 体のウィンドウの一辺
  WINDOW_SIZE: 160,
};
