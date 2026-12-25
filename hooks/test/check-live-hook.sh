#!/usr/bin/env bash
# 本物の Claude Code からフックを動かし、プロセスの番号が記録されるかを確かめる。
# 自動テスト（test-avatar-state.sh）は、プロセスを探す部分を確かめないため。
# 使い方: フックを登録したこのリポジトリで bash hooks/test/check-live-hook.sh
# 注意: claude -p を 1 回動かすので、短い応答 1 回分の利用枠を使う。
#       状態の書き先は一時フォルダに変えるので、表示中のアバターには影響しない。

cd "$(dirname "${BASH_SOURCE[0]}")/../.." || exit 1
command -v claude >/dev/null || { echo "失敗: claude が見つからない"; exit 1; }
TMP="$(mktemp -d)"
[ -n "$TMP" ] && [ -d "$TMP" ] || { echo "失敗: mktemp に失敗"; exit 1; }
trap 'rm -rf "$TMP"' EXIT

AGENT_AVATAR_STATE_DIR="$TMP" timeout 60 claude -p --model haiku "「はい」とだけ答えてください" </dev/null >/dev/null 2>&1
RC=$?
[ "$RC" -eq 0 ] || { echo "失敗: claude -p が終了コード $RC で終わった"; exit 1; }
if grep -Eqs '^\{"pid":[0-9]+,"process_started":[0-9]{13},"session_started":[0-9]{13}\}$' "$TMP"/*.proc; then
  echo "成功: 本物のフックが、プロセスの番号を記録した"
else
  echo "失敗: プロセスの記録（.proc）が無いか、形が違う。フックを登録しているかも確かめる"
  exit 1
fi
