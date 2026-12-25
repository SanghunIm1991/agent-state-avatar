#!/usr/bin/env bash
# avatar-state.sh: Claude Code のフックから呼ばれ、セッションの状態をファイルに書く。
#
# 使い方: bash avatar-state.sh <start|thinking|tool|waiting|done|failed|interrupted|end>
#   標準入力にフックの入力の JSON が来る。
#
# 読むもの: 標準入力の全体を受け取るが、取り出すのは session_id（と start のときの source）だけ。
#   done のときは、裏の作業の種類（type）にサブエージェントがあるかだけを調べる（書かない）。
#   プロンプト・ツールの入力・コマンドなどの中身は、書かず・出力しない。
# 書くもの: 状態のフォルダ（環境変数 AGENT_AVATAR_STATE_DIR、無ければ /tmp/agent-state-avatar）に
#   <session_id>.json    ... 状態を 1 行の JSON で（一時ファイルに書いてから mv で置き換える）
#   <session_id>.started ... 開始の印（UNIX 秒。無いときだけ作る）
#   <session_id>.proc    ... start のとき、Claude Code のプロセスの番号と開始時刻（アプリが、動いているかを
#                            確かめるため）。親のプロセスをたどって調べる。見つからなければ書かない
#   end のときは、.json と .started だけを消す。.proc は残し、プロセスが終わった後にアプリが消す
#   （end の後に別のフックが .json を作り直しても、終わったセッションだと分かるようにするため）。
# 失敗しても何も出力せず、終了コード 0 で終わる（Claude Code の動作に影響させない）。

# 親のプロセスを Windows の側でたどり、いちばん近い claude.exe の「番号 開始時刻（UNIX ミリ秒）」を出す。
# 読むのは番号・親の番号・名前・開始時刻だけ（コマンドラインは読まない）
find_claude() {
  local ps="${SYSTEMROOT:-}/System32/WindowsPowerShell/v1.0/powershell.exe" win
  [ -n "${SYSTEMROOT:-}" ] && [ -f "$ps" ] || return 1
  win=$(cat "/proc/$$/winpid" 2>/dev/null)
  printf '%s' "$win" | grep -Eq '^[0-9]+$' || return 1
  "$ps" -NoProfile -NonInteractive -Command "
    \$id = $win
    for (\$i = 0; \$i -lt 10 -and \$id; \$i++) {
      \$p = Get-CimInstance Win32_Process -Filter \"ProcessId=\$id\" -Property ProcessId,ParentProcessId,Name,CreationDate
      if (-not \$p) { break }
      # 親が子より後に始まっていたら、親は終わっていて、番号が別のプロセスに使い回されている
      if (\$prev -and \$p.CreationDate -gt \$prev) { break }
      \$prev = \$p.CreationDate
      if (\$p.Name -eq 'claude.exe') { '{0} {1}' -f \$p.ProcessId, ([DateTimeOffset]\$p.CreationDate).ToUnixTimeMilliseconds(); break }
      \$id = \$p.ParentProcessId
    }" </dev/null | tr -d '\r'
}

main() {
  local arg="${1:-}" state
  case "$arg" in
    start) state=idle ;;
    thinking) state=thinking ;;
    tool) state=tool ;;
    waiting) state=waiting ;;
    done) state=done ;;
    failed) state=failed ;;
    interrupted) state=idle ;; # 中断（Esc など）したら待機に戻す
    end) state=end ;;
    *) return 0 ;;
  esac

  local input id source resumed dir now now_ms tmp proc
  input=$(cat)
  id=$(printf '%s' "$input" | grep -o '"session_id"[[:space:]]*:[[:space:]]*"[^"]*"' | head -n 1 \
    | sed 's/^"session_id"[[:space:]]*:[[:space:]]*"\(.*\)"$/\1/')
  printf '%s' "$id" | grep -Eq '^[A-Za-z0-9_-]{1,128}$' || return 0

  dir="${AGENT_AVATAR_STATE_DIR:-/tmp/agent-state-avatar}"

  if [ "$state" = end ]; then
    [ -d "$dir" ] || return 0
    rm -f "$dir/$id.json" "$dir/$id.started"
    return 0
  fi

  # メインの応答が終わっても、サブエージェントが裏に残っている間は、完了にせず考え中にする。
  # 文字列の中の引用符は \" になるので、応答の文に同じ語があっても当たらない
  if [ "$arg" = done ] && printf '%s' "$input" | grep -Eq '"type"[[:space:]]*:[[:space:]]*"subagent"'; then
    state=thinking
  fi

  resumed=false
  if [ "$arg" = start ]; then
    source=$(printf '%s' "$input" | grep -o '"source"[[:space:]]*:[[:space:]]*"[^"]*"' | head -n 1 \
      | sed 's/^"source"[[:space:]]*:[[:space:]]*"\(.*\)"$/\1/')
    [ "$source" = resume ] && resumed=true
    # 会話の圧縮でも SessionStart が起きる。作業の途中のことがあるので、今の状態を変えない
    [ "$source" = compact ] && [ -f "$dir/$id.json" ] && return 0
  fi

  mkdir -p "$dir" 2>/dev/null
  [ -d "$dir" ] || return 0
  chmod 700 "$dir" 2>/dev/null # Git Bash の一部の環境では失敗するので無視する
  now=$(date +%s)
  now_ms=$(date +%s%3N)

  # 開始の印: 無いときだけ作る（noclobber）
  if [ ! -e "$dir/$id.started" ]; then
    ( set -C; printf '%s\n' "$now" > "$dir/$id.started" ) 2>/dev/null
  fi

  tmp=$(mktemp "$dir/.$id.json.tmp.XXXXXX") || return 0
  if printf '{"session_id":"%s","state":"%s","time":%s,"resumed":%s}\n' "$id" "$state" "$now" "$resumed" > "$tmp"; then
    mv -f "$tmp" "$dir/$id.json" || rm -f "$tmp"
  else
    rm -f "$tmp"
  fi

  # プロセスを調べるのは約 1 秒かかるので、状態を書いた後に行う
  if [ "$arg" = start ]; then
    proc=$(find_claude)
    if ! printf '%s' "$proc" | grep -Eq '^[0-9]+ [0-9]+$'; then
      # 見つからないときは、再開する前の（終わったプロセスの）記録を消す。残すと、終わったものとして扱われる
      rm -f "$dir/$id.proc"
      return 0
    fi
    tmp=$(mktemp "$dir/.$id.proc.tmp.XXXXXX") || return 0
    if printf '{"pid":%s,"process_started":%s,"session_started":%s}\n' "${proc% *}" "${proc#* }" "$now_ms" > "$tmp"; then
      mv -f "$tmp" "$dir/$id.proc" || rm -f "$tmp"
    else
      rm -f "$tmp"
    fi
  fi
  return 0
}

main "$@" >/dev/null 2>&1
exit 0
