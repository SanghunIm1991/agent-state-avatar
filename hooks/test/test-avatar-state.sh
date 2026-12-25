#!/usr/bin/env bash
# avatar-state.sh のテスト。一時フォルダを状態のフォルダにして実行し、終わったら消す。
# 使い方: bash hooks/test/test-avatar-state.sh（成功・失敗の件数を表示し、失敗があれば終了コード 1）

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SCRIPT="$HERE/../avatar-state.sh"
TMP="$(mktemp -d)"
[ -n "$TMP" ] && [ -d "$TMP" ] || { echo "mktemp に失敗"; exit 1; }
trap 'rm -rf "$TMP"' EXIT
export AGENT_AVATAR_STATE_DIR="$TMP/state"
D="$AGENT_AVATAR_STATE_DIR"
PASS=0; FAIL=0

check() { # 説明 と 条件の終了コード
  if [ "$2" -eq 0 ]; then PASS=$((PASS+1)); else FAIL=$((FAIL+1)); echo "失敗: $1"; fi
}
run() { # 引数 と 標準入力
  OUT=$(printf '%s' "$2" | bash "$SCRIPT" $1 2>&1); RC=$?
}
reset() { rm -rf "$D"; }
count() { [ -d "$D" ] && ls -A "$D" | wc -l | tr -d ' ' || echo 0; }
has() { grep -q -- "$2" "$1"; }

# thinking
reset
run thinking '{"session_id":"abc-123","prompt":"secret text"}'
check "thinking: 出力が空" $([ -z "$OUT" ] && echo 0 || echo 1)
check "thinking: 終了コード 0" $([ "$RC" -eq 0 ] && echo 0 || echo 1)
check "thinking: json ができる" $([ -f "$D/abc-123.json" ] && echo 0 || echo 1)
J=$(cat "$D/abc-123.json" 2>/dev/null)
check "thinking: state" $(echo "$J" | grep -q '"state":"thinking"' && echo 0 || echo 1)
check "thinking: session_id" $(echo "$J" | grep -q '"session_id":"abc-123"' && echo 0 || echo 1)
check "thinking: resumed=false" $(echo "$J" | grep -q '"resumed":false' && echo 0 || echo 1)
check "thinking: time が数字" $(echo "$J" | grep -Eq '"time":[0-9]+,' && echo 0 || echo 1)
check "プロンプトの中身を書かない" $(grep -rq 'secret' "$D" && echo 1 || echo 0)

# started
check "started ができる" $([ -f "$D/abc-123.started" ] && echo 0 || echo 1)
check "started が数字 1 行" $(grep -Eq '^[0-9]+$' "$D/abc-123.started" && echo 0 || echo 1)
echo 1000 > "$D/abc-123.started"
run tool '{"session_id":"abc-123"}'
check "2 回めで started が変わらない" $([ "$(cat "$D/abc-123.started")" = 1000 ] && echo 0 || echo 1)
check "tool で state=tool" $(has "$D/abc-123.json" '"state":"tool"' && echo 0 || echo 1)

# 状態の対応
for pair in start:idle waiting:waiting done:done failed:failed interrupted:idle; do
  run "${pair%%:*}" '{"session_id":"m1"}'
  check "対応 ${pair}" $(has "$D/m1.json" "\"state\":\"${pair##*:}\"" && echo 0 || echo 1)
done

# サブエージェントが裏に残っているときの Stop（done）
reset
run done '{"session_id":"b1","background_tasks":[{"id":"x","type":"shell","status":"running","command":"secret cmd"},{"id":"y","type":"subagent","status":"running","description":"secret text"}],"session_crons":[]}'
check "done: サブエージェントが残っていれば thinking" $(has "$D/b1.json" '"state":"thinking"' && echo 0 || echo 1)
check "done: 残っている作業の中身を書かない" $(grep -rq 'secret' "$D" && echo 1 || echo 0)
check "done: 出力が空・終了コード 0" $([ -z "$OUT" ] && [ "$RC" -eq 0 ] && echo 0 || echo 1)
run done '{"session_id":"b1","background_tasks":[],"session_crons":[]}'
check "done: 全部終われば done" $(has "$D/b1.json" '"state":"done"' && echo 0 || echo 1)
run done '{ "session_id": "b2", "background_tasks": [ { "id": "y", "type": "subagent" } ] }'
check "done: 空白入りの JSON でも thinking" $(has "$D/b2.json" '"state":"thinking"' && echo 0 || echo 1)
run done '{"session_id":"b3","background_tasks":[{"id":"x","type":"shell","status":"running"}]}'
check "done: シェルだけなら done" $(has "$D/b3.json" '"state":"done"' && echo 0 || echo 1)
run done '{"session_id":"b4","last_assistant_message":"\"background_tasks\":[{\"type\":\"subagent\"}]","background_tasks":[]}'
check "done: 応答の文の中の語では変わらない" $(has "$D/b4.json" '"state":"done"' && echo 0 || echo 1)
run failed '{"session_id":"b5","background_tasks":[{"id":"y","type":"subagent"}]}'
check "failed: サブエージェントが残っていても failed" $(has "$D/b5.json" '"state":"failed"' && echo 0 || echo 1)

# resumed
reset
run start '{"session_id":"r1","source":"resume"}'
check "start+resume で true" $(has "$D/r1.json" '"resumed":true' && echo 0 || echo 1)
run start '{"session_id":"r2","source":"startup"}'
check "start+startup で false" $(has "$D/r2.json" '"resumed":false' && echo 0 || echo 1)
run thinking '{"session_id":"r3","source":"resume"}'
check "thinking に resume が混ざっても false" $(has "$D/r3.json" '"resumed":false' && echo 0 || echo 1)

# プロセスの記録（.proc）: Claude Code の中で実行したときだけ書かれる。書かれたら決まった形であること
P="$D/r2.proc"
check "proc: 無いか、決まった形の 1 行" $([ ! -e "$P" ] || grep -Eq '^\{"pid":[0-9]+,"process_started":[0-9]{13},"session_started":[0-9]{13}\}$' "$P" && echo 0 || echo 1)
check "proc: start 以外では作らない" $([ ! -e "$D/r3.proc" ] && echo 0 || echo 1)
[ -e "$P" ] && echo "（claude.exe が見つかり、.proc の形を確かめた）" || echo "（claude.exe の外で実行したので、.proc は書かれなかった）"

# プロセスが見つからない再開では、前の記録を消す（SYSTEMROOT を空にすると、必ず見つからない）
echo '{"pid":1,"process_started":1,"session_started":1}' > "$D/r5.proc"
OUT=$(printf '%s' '{"session_id":"r5","source":"resume"}' | SYSTEMROOT= bash "$SCRIPT" start 2>&1)
check "proc: 見つからなければ、前の記録を消す" $([ ! -e "$D/r5.proc" ] && [ -f "$D/r5.json" ] && [ -z "$OUT" ] && echo 0 || echo 1)

# 会話の圧縮では、今の状態を変えない
run tool '{"session_id":"k1"}'
run start '{"session_id":"k1","source":"compact"}'
check "start+compact で状態が変わらない" $(has "$D/k1.json" '"state":"tool"' && echo 0 || echo 1)
run start '{"session_id":"k2","source":"compact"}'
check "start+compact でも、状態が無ければ書く" $(has "$D/k2.json" '"state":"idle"' && echo 0 || echo 1)

run interrupted '{"session_id":"r4","source":"user","reason":"stop"}'
check "interrupted で false" $(has "$D/r4.json" '"resumed":false' && echo 0 || echo 1)

# end
reset
run thinking '{"session_id":"e1"}'
run thinking '{"session_id":"e2"}'
echo x > "$D/other.txt"
echo p > "$D/e1.proc"
run end '{"session_id":"e1"}'
check "end で json が消える" $([ ! -e "$D/e1.json" ] && echo 0 || echo 1)
check "end で started が消える" $([ ! -e "$D/e1.started" ] && echo 0 || echo 1)
check "end で proc は残る" $([ -f "$D/e1.proc" ] && echo 0 || echo 1)
check "ほかのセッションが残る" $([ -f "$D/e2.json" ] && [ -f "$D/e2.started" ] && echo 0 || echo 1)
check "無関係のファイルが残る" $([ -f "$D/other.txt" ] && echo 0 || echo 1)
check "end: 出力が空・終了コード 0" $([ -z "$OUT" ] && [ "$RC" -eq 0 ] && echo 0 || echo 1)

# 不正な session_id
LONG=$(printf 'a%.0s' $(seq 1 129))
for body in '{"session_id":"../x"}' '{"session_id":""}' '{"session_id":"a b"}' "{\"session_id\":\"$LONG\"}" '{}' ''; do
  reset
  run thinking "$body"
  check "不正な入力で何も作られない: ${body:0:30}" $([ "$(count)" = 0 ] && [ "$RC" -eq 0 ] && [ -z "$OUT" ] && echo 0 || echo 1)
done
reset
run end '{"session_id":"../x"}'
check "end の不正な id で終了コード 0" $([ "$RC" -eq 0 ] && echo 0 || echo 1)
ls "$TMP" | grep -qv '^state$' && check "フォルダの外に何も作られない" 1

# 不明な引数・引数なし
reset
run bogus '{"session_id":"z1"}'
check "不明な引数: 何も作られない" $([ "$(count)" = 0 ] && [ "$RC" -eq 0 ] && [ -z "$OUT" ] && echo 0 || echo 1)
OUT=$(printf '%s' '{"session_id":"z1"}' | bash "$SCRIPT" 2>&1); RC=$?
check "引数なし: 何も作られない" $([ "$(count)" = 0 ] && [ "$RC" -eq 0 ] && [ -z "$OUT" ] && echo 0 || echo 1)

# 一時ファイルが残らない
reset
run thinking '{"session_id":"t1"}'
run done '{"session_id":"t1"}'
check "一時ファイルが残らない" $([ -z "$(ls -A "$D" | grep -E '^\.[A-Za-z0-9_-]+\.json\.tmp\.[A-Za-z0-9]{6,}$')" ] && echo 0 || echo 1)
echo "成功: $PASS 件 / 失敗: $FAIL 件"
[ "$FAIL" -eq 0 ] || exit 1
