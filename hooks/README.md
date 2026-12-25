# hooks

Claude Code のフックから呼ばれ、状態をファイルに書くスクリプトと、その登録の例です。

## 中身

- `avatar-state.sh`: 引数（`start`・`thinking`・`tool`・`waiting`・`done`・`failed`・`interrupted`・`end`）に応じて、状態のフォルダに `<session_id>.json` と `<session_id>.started` を書く。標準入力の全体を受け取るが、取り出すのは `session_id`（と、`start` のときの `source`）だけ。`start` のときは、Claude Code のプロセスの番号と開始時刻を調べ、`<session_id>.proc` に書く（親のプロセスの番号・名前・開始時刻だけを読む）。`done` のときは、裏に残っている作業の種類（`background_tasks` の `type`）にサブエージェントがあるかだけを調べる。プロンプトやコマンドの中身は書かず、出力もしない
- `settings.local.example.json`: 登録の例。Claude Code は、このファイルを自動では読まない
- `test/test-avatar-state.sh`: スクリプトのテスト（`bash hooks/test/test-avatar-state.sh`）

## 登録の仕方

登録から動作の確認までの手順（バックアップ・JSON の確かめ・`/hooks` での確かめを含む）は、[docs/setup/run_prototype.md](../docs/setup/run_prototype.md) の 4〜6 節に、ほかのリポジトリで使うときの登録は 7 節に、新しい版に更新するときの入れ替えは 8 節にあります。ここでは要点だけを示します。

1. `settings.local.example.json` の `hooks` の部分を、自分の `.claude/settings.local.json` に写す。clone しただけで動かないよう、共有の `.claude/settings.json` には入れない。例をそのまま写して動くのは、このリポジトリだけ。ほかのリポジトリでは、`$CLAUDE_PROJECT_DIR` を clone した場所の絶対パスに置き換える（スクリプトは写さない）
2. 登録するもの

| イベント | 引数 | 意味 |
| --- | --- | --- |
| SessionStart | start | 待機。会話の圧縮で起きたときは、状態を変えない |
| UserPromptSubmit | thinking | 考え中 |
| PreToolUse | tool | ツールの実行中 |
| PostToolUse・PostToolUseFailure | thinking | 考え中に戻る |
| Notification（matcher `permission_prompt`） | waiting | 判断待ち |
| Stop | done | 完了。サブエージェントが裏に残っている間は、考え中のまま |
| StopFailure | failed | 失敗 |
| Interrupt | interrupted | 中断（Esc など）したら待機に戻る（Claude Code 2.1.335 以降） |
| SessionEnd | end | 状態と開始の印のファイルを消す（`.proc` は、プロセスが終わった後にアプリが消す） |

3. `"async": true` は、フックの完了を待たずに Claude Code が先へ進む指定。アバターの更新が Claude Code の動作を遅らせないようにするために付ける。`Interrupt` では無視されるので付けない

## 環境によって違いうること

実機で確かめた範囲は、[docs/setup/run_prototype.md](../docs/setup/run_prototype.md) の冒頭にまとめている。

- `$CLAUDE_PROJECT_DIR` でこのフォルダの場所を指せない環境では、スクリプトの絶対パスに書き換える
- 状態のフォルダは、既定で `/tmp/agent-state-avatar`。アプリ側の既定（Windows では `os.tmpdir()` 配下）と同じ場所になる想定だが、環境によって違いうる。確かめ方は、アプリの起動時のログの `[avatar] 状態のフォルダ: …` と、Git Bash で `cygpath -w /tmp/agent-state-avatar` を実行した出力が同じフォルダかを比べる。違えば、環境変数 `AGENT_AVATAR_STATE_DIR` をフックとアプリの両方に同じ値で設定する。`AGENT_AVATAR_STATE_DIR` には、このアバター専用のフォルダを指す（ホームや作業フォルダなど、ほかのファイルがあるフォルダを指さない）。アプリは、古い状態のファイルをこのフォルダから消すため
