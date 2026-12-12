# 技術選定の調査

元アイデア（`docs/idea_origin.md`）の「技術選定で調べること」を、公式ドキュメントの一次情報だけで調べた結果をまとめる。調査日は 2026-12-12。主張ごとに出典の番号（末尾の「出典」の一覧）を付けている。出典の文は丸写しせず、自分の言葉で要約した。

## 1. Claude Code のフック（状態の検知）

出典は、Claude Code 公式ドキュメントの「Hooks reference」（[1]）が中心。以下で `[1]` の後ろの語は、そのページの節の見出し（アンカー）の名前。ページは約 30 万字と長く、取得の道具が要約して返したため、細部（特に表記・版の条件）は、実装の前に原文で再確認することを勧める。

### 1-1. フックのイベント一覧（アバターに関係するもの）

公式の一覧には 35 のイベントがある [1]（Matcher syntax の節の上の表）。アバターに関係するものを抜き出す。残りは、ファイルの変更・作業フォルダの変更・コンパクション・worktree・モデルの切り替え・MCP の入力要求などで、この調査では扱わない。

| イベント | 発火するとき | matcher の絞り込み先 |
|---|---|---|
| `SessionStart` | セッションの開始・再開 | 開始の仕方: `startup` / `resume` / `clear` / `compact` / `fork` |
| `UserPromptSubmit` | プロンプトの送信時（Claude が処理する前）。Claude が自分で始めたターンでも発火する | matcher なし |
| `PreToolUse` | ツールの呼び出しの前（ブロックもできる） | ツール名 |
| `PermissionRequest` | ツールの呼び出しに許可の判断が要るとき | ツール名 |
| `PermissionDenied` | 自動モード（auto mode）の判定が呼び出しを拒否したとき（通常の許可ダイアログの拒否では発火しない） | ツール名 |
| `PostToolUse` | ツールの呼び出しが成功した後 | ツール名 |
| `PostToolUseFailure` | ツールの呼び出しが失敗した後 | ツール名 |
| `PostToolBatch` | 並列のツール呼び出しがまとめて終わった後、次のモデルの呼び出しの前 | matcher なし |
| `Notification` | Claude Code が通知を出したとき | 通知の種類（`permission_prompt` / `idle_prompt` など） |
| `SubagentStart` / `SubagentStop` | サブエージェントの起動・終了 | エージェントの種類 |
| `Stop` | Claude が応答を終えたとき | matcher なし |
| `StopFailure` | API のエラーでターンが終わったとき（`Stop` の代わりに発火する） | エラーの種類 |
| `Interrupt` | 中断（Esc など）でメインの会話のターンが終わったとき | 中断の起点: `user` / `session` / `system` |
| `SessionEnd` | セッションの終了 | 終了の理由 |

- matcher の書き方: `*`・空文字・省略は全件に合う。英数字・`_`・`-`・空白・`,`・`|` だけなら完全一致の列挙（`|` か `,` で区切る）で、それ以外の文字を含むと JavaScript の正規表現（部分一致）になる [1]（Matcher syntax）。
- `Stop` はユーザーの中断では発火しない。中断は `Interrupt` が受け持ち、API エラーは `StopFailure` が受け持つ [1]（Stop・StopFailure・Interrupt の節）。`Interrupt` は Claude Code v2.1.335 以降が必要で、終了処理中と、`Ctrl+Enter` で待ち行列のメッセージを送って中断したときには動かない [1]（Interrupt）。
- `PreToolUse` が発火しない場合がある: スキルに埋め込んだ `` !`<command>` `` の実行、プロンプト中の `@` で参照したファイルの挿入（ツール呼び出しを介さない）、`EndConversation` [1]（PreToolUse の周辺の説明）。

### 1-2. 入力の JSON の項目

コマンド形式のフックは、JSON を標準入力（stdin）で受け取る。HTTP 形式のフックは同じ JSON を POST の本文で受け取る [1]（Hook input and output）。

**共通の項目** [1]（Common input fields）

| 項目 | 中身 | 中身を含むか |
|---|---|---|
| `session_id` | セッションの識別子 | 含まない |
| `prompt_id` | 処理中のプロンプトの UUID。最初の入力までは無い | 含まない |
| `transcript_path` | 会話の記録（JSON）のパス | ファイルのパス |
| `cwd` | フックの実行時の作業フォルダ | ファイルのパス |
| `scratchpad_dir` | セッションの一時フォルダ（v2.1.257 以降） | ファイルのパス |
| `permission_mode` | `default` / `plan` / `acceptEdits` / `auto` / `dontAsk` / `bypassPermissions` | 含まない |
| `effort` | `level`（low〜max）を持つオブジェクト | 含まない |
| `hook_event_name` | 発火したイベント名 | 含まない |
| `agent_id` / `agent_type` | サブエージェント（またはチームメイト）の中で発火したときの識別子・名前 | 含まない |

**イベント固有の項目**（太字が、プロンプトやコマンドの中身・パスなどの中身を含みうる項目）

| イベント | 固有の項目 | 備考 |
|---|---|---|
| `SessionStart` | `source`、`model`（`/clear` の後などは無いことがある） | 中身は含まない [1]（SessionStart） |
| `UserPromptSubmit` | **`prompt`**（送った本文）、`session_title`（カスタムのタイトルがあるとき） | スキルやコマンドのときは、展開後ではなく打った行そのもの [1]（UserPromptSubmit input） |
| `PreToolUse` | `tool_name`、**`tool_input`**（コマンド・ファイルのパスなど）、`tool_use_id` | `tool_name` と `tool_use_id` は中身ではない [1]（PreToolUse input） |
| `PermissionRequest` | `tool_name`、**`tool_input`**、`mcp_server`（MCP のとき）、**`permission_suggestions`**（提案の規則に中身が入りうる） | `tool_use_id` は無い [1]（PermissionRequest input） |
| `PermissionDenied` | `tool_name`、**`tool_input`**、`tool_use_id`、`reason` | [1]（PermissionDenied input） |
| `PostToolUse` | `tool_name`、**`tool_input`**、**`tool_response`**（出力・ファイルの中身）、`tool_use_id`、`duration_ms` | [1]（PostToolUse input） |
| `PostToolUseFailure` | `tool_name`、**`tool_input`**、**`error`**（Bash・PowerShell では、1 行目が通常 `Exit code N`、続いて出力）、`is_interrupt`、`duration_ms` | [1]（PostToolUseFailure input） |
| `Notification` | `message`、`title`（任意）、`notification_type` | 公式の例の `message` は「Claude needs your permission」のようなシステムの文言 [1]（Notification） |
| `Stop` | `stop_hook_active`、**`last_assistant_message`**（最終応答の本文）、**`background_tasks`**（`description`・`command` に中身が入りうる）、**`session_crons`**（`prompt` を含む） | [1]（Stop） |
| `StopFailure` | `error`（`rate_limit` / `authentication_failed` / `billing_error` / `server_error` / `max_output_tokens` / `unknown` など）、`error_details`、`last_assistant_message`（API のエラー文） | 中身は含まない [1]（StopFailure） |
| `Interrupt` | `source`（`user` / `session` / `system`）、`reason`（`stop` / `permission_denied` / `rewind` / `other`）、`via` | 中身は含まない [1]（Interrupt） |
| `SubagentStart` | `agent_id`、`agent_type` | 中身は含まない [1]（SubagentStart） |
| `SubagentStop` | `stop_hook_active`、`agent_id`、`agent_type`、**`agent_transcript_path`**、**`last_assistant_message`**（など） | [1]（SubagentStop） |
| `SessionEnd` | `reason`: `clear` / `resume` / `logout` / `prompt_input_exit` / `other` | 中身は含まない [1]（SessionEnd） |

要点: 状態だけがほしいなら、**`hook_event_name`・`session_id`・`tool_name`・`notification_type`・`error`（StopFailure）** など、中身を含まない項目だけで足りる。`prompt`・`tool_input`・`tool_response`・`last_assistant_message`・`error`（PostToolUseFailure）・`transcript_path`・`cwd` には中身やパスが入りうるので、アバター側のスクリプトでは読み捨て、記録・送信しない作りにできる。なお、公式は、フックでプロンプトをブロックしても、記録（transcript）やプロンプトの履歴には残りうると述べている [1]（UserPromptSubmit の周辺）。

`Notification` の `notification_type` の値（公式の一覧）[1]（Notification）:

- `permission_prompt`: ツールの使用などの承認待ち（待ちが約 6 秒続いたとき）
- `idle_prompt`: Claude が終わって約 60 秒たち、ユーザーが何も打っていない（バックグラウンドのエージェントが動いていないことも条件）
- `auth_success` / `auth_storage_failure`: 認証の完了／認証情報を保存できなかった
- `elicitation_dialog` / `elicitation_url_dialog` / `elicitation_complete` / `elicitation_response`: MCP の入力要求まわり
- `agent_needs_input` / `agent_completed`: バックグラウンドのセッションの入力待ち／完了
- `quota_auto_resume_fired` / `quota_auto_resume_stale` / `quota_auto_resume_disabled`: 利用上限での停止と自動再開まわり
- `plugin_notification`: mod が通知を出した

### 1-3. 6 つの状態との対応（元アイデアの表を、確かめた事実で置き換える）

| 状態 | 検知に使えるイベント | 確かめた事実・注意 |
|---|---|---|
| 待機 | `SessionStart`（開始）。「戻す」きっかけは、アバター側のタイマー（`Stop` の後の一定時間）か、`Notification` の `idle_prompt`、`SessionEnd` | 「待機に戻す」専用のイベントは無い。`idle_prompt` は「Claude が終わって約 60 秒、ユーザー入力なし」で発火する [1]（Notification）ので、「完了の表示を消して待機に戻す」きっかけに使えるが、60 秒より短い間隔にしたいときはタイマーが要る |
| 考え中 | `UserPromptSubmit` | プロンプトの送信で発火する。Claude が自分で始めたターンでも発火する [1]（イベント一覧）。`prompt` は読まなくてよい |
| ツールの実行中 | `PreToolUse`（実行前）、終了は `PostToolUse` / `PostToolUseFailure` | `tool_name`（`Bash`・`Edit` など）で見た目を分けられる。ただし 1-1 のとおり `PreToolUse` が発火しない場合がある。並列のツールは `PostToolBatch` でまとめて終わりが分かる |
| 判断待ち | `Notification`（`notification_type` が `permission_prompt`）、または `PermissionRequest` | 通知の種類の項目（`notification_type`）がある。`permission_prompt` は待ちが約 6 秒続いてから発火する [1]（Notification）ので、すぐに出したいなら `PermissionRequest`（許可の判断が要るとき）の方が早い。ただし `PermissionRequest` の入力には `tool_input` が入る。また、MCP の入力要求の待ちは `elicitation_dialog` で区別できる |
| 完了 | `Stop` | 応答を終えたとき。ユーザーの中断では発火せず、`Interrupt` が受け持つ。API エラーは `StopFailure` |
| 失敗 | `PostToolUseFailure`（ツールの失敗）、`StopFailure`（API エラーでターンが終わった） | `PostToolUseFailure` は「ツールの呼び出しが失敗した後」に発火し、Bash・PowerShell では `error` の 1 行目が `Exit code N` になる。ただし、公式は `error` の文面を表示用と扱い、判定には `tool_name`・`is_interrupt`・`Exit code N` の行を使うよう書いている [1]（PostToolUseFailure input）。中断（`is_interrupt: true`）と、実行前に拒否された呼び出し（未知のツール名・スキーマ違反・許可の拒否）は、このイベントでは区別・除外される。ツールを中断（cancel）したときは発火しない。「失敗」を、ツールの失敗（終了コード）とみなすか、API のエラーとみなすかは、設計で決める |
| （追加の候補）中断 | `Interrupt` | `Stop` と別。「完了」と見分けて、待機に戻す表示にできる |
| （追加の候補）サブエージェント | `SubagentStart` / `SubagentStop` | 「ツールの実行中」の一種として扱える。`agent_id` で区別 |

### 1-4. 複数のセッションを区別する手がかり

- 全イベントの入力に `session_id` がある [1]（Common input fields）。セッションごとの状態の保存（ファイル名や識別子）に使える。
- サブエージェントの中で発火したフックは `agent_id`・`agent_type` が付く（同上）。メインとサブエージェントを分けられる。
- `cwd`（作業フォルダ）やセッションのタイトル（`session_title`、`UserPromptSubmit` のときだけ、タイトルがあるとき）も手がかりにはなるが、パスや中身を含みうるので、アバターに渡す・保存するのは `session_id` だけにする方が、元アイデアの方針に合う。
- セッションの終了は `SessionEnd`（`reason`）で分かる。ただし、`SessionEnd` のフックの処理時間の枠は既定で 1.5 秒。全体の枠は、設定ファイルにあるフックごとの `timeout` のうち最大の値に合わせて、最大 60 秒まで自動で広がる。環境変数 `CLAUDE_CODE_SESSIONEND_HOOKS_TIMEOUT_MS`（ミリ秒）で明示的に上書きもでき、こちらには上限の記述が無い [1]（SessionEnd）。表示側の「このセッションの表示を消す」ために使う場合は、短く終わる処理にする。

### 1-5. フックの実行のされ方（アバターの設計に関わること）

- **形式**: コマンド（`command`）・HTTP（`http`）・MCP ツール（`mcp_tool`）・プロンプト（`prompt`）・エージェント（`agent`）の 5 種類。イベントによって使える形式が違い、`Notification`・`SessionEnd` などは `command`・`http`・`mcp_tool` だけ。`agent` は実験的 [1]（Hook handler types / Agent-based hooks）。`http` を使えば、手元の表示アプリへ直接 POST することもできる（宛先を手元に限る設計は設計者の責任）。
- **コマンドの書き方**: `command` に実行するコマンドを書く。`args` を付けると、シェルを通さずその実行ファイルを直接起動する（`shell` は無視される）[1]（Command hook fields）。`shell` は `"bash"`（Windows では Git Bash）か `"powershell"`。省略時は `bash`、Windows で Git Bash が無ければ `powershell` [1]（Command hook fields）。
- **タイムアウト**: 既定は、コマンドが 600 秒、プロンプトが 30 秒、エージェントが 60 秒。`UserPromptSubmit`・`Interrupt` などは 30 秒、`SessionEnd` は 1.5 秒の共有枠。`timeout` の単位は秒 [1]（Exit code output の Timeouts）。
- **並列**: 同じイベントに合う複数のフックは並列で動く。同じ処理を複数の設定ファイルに書いても 1 回だけ実行される [1]（Hook handler fields）。
- **非同期**: コマンド形式で `"async": true` を付けると、Claude を待たせずにバックグラウンドで動く。非同期のフックは、動作の制御（`decision`・`continue` など）ができない。バックグラウンドになった後は `timeout` が適用されない（`asyncRewake` は適用される）。`claude -p` では、終わっていない非同期のフックはセッションの終わりに強制終了される [1]（Run hooks in the background）。アバターは状態を受け取るだけなので、`async` にして Claude を遅らせない作りにしやすい。
- **出力が Claude Code の動作に影響する条件**: 終了コード 0 は成功。2 は、ブロックできるイベントでブロック（`PreToolUse` は、JSON で `allow` を返しても、終了コード 2 ならブロックされたまま）。それ以外の非 0 は、ブロックしないエラー（`onFailure: "block"` を設定した場合を除く。v2.1.295 以降）。標準出力のプレーンテキストが Claude の文脈に入るのは、`UserPromptSubmit`・`UserPromptExpansion`・`SessionStart`・`PostModelSwitch` だけ [1]（Exit code output）。状態を送るだけのフックは、何も出力せず終了コード 0 で終わらせれば、Claude の動作に影響しない。`Notification`・`StopFailure`・`Interrupt` は、出力・終了コードの効果がほぼ無い（ブロックも変更もできない）[1]（各イベントの節）。`Stop` は、終了コード 2 で応答を続けさせてしまう（連続 8 回が上限）ので、アバターのフックは終了コード 2 を返さない [1]（Stop）。
- **Windows**: 公式は、Windows で `"shell": "powershell"` を指定してフックを PowerShell で動かす方法を載せている。PowerShell 7 以降の `pwsh.exe` を自動で見つけ、無ければ `powershell.exe`（Windows PowerShell 5.1）に戻る。プロジェクトのフォルダの参照は `${CLAUDE_PROJECT_DIR}` か `$env:CLAUDE_PROJECT_DIR` と書く（素の `$CLAUDE_PROJECT_DIR` は PowerShell で空になる）[1]（Windows PowerShell tool）。別の節の例には、`powershell.exe -NoProfile -ExecutionPolicy Bypass -File <script>` の形もある [1]（PreModelSwitch・Elicitation の例）。実行ポリシーの `Bypass` は、このPCの方針（実行制限の緩和は承認が要る）に触れるので、採るなら別途確認する。
- **設定ファイル**: フックは設定ファイルの `hooks` に書く（イベント名 → matcher → hooks の配列の入れ子）[1]（Matcher syntax の例）。設定ファイルの置き場の違い（ユーザー・プロジェクト・ローカル）の詳細は、この調査では確かめていない。

### 1-6. セキュリティ上の注意（公式の記述）

- コマンド形式のフックは、ユーザーの全権限でシェルのコマンドを実行する。ファイルの変更・削除・参照ができるので、設定に入れる前に確認とテストをするよう、公式が警告している [1]（Security considerations / Disclaimer）。
- 対話のセッションでは、ワークスペースの信頼のダイアログを承認するまで、`~/.claude/settings.json` を含むすべての設定ファイルのフックは動かない。`-p`（非対話）・SDK のセッションでは、ダイアログは出ず、フォルダを信頼済みとして扱うので、リポジトリの `.claude/settings.json` のフックが、信頼していないフォルダでも動く。他人のリポジトリで `claude -p` を使う前に、`.claude/` の設定を確認するか、`--bare` を使うか、`--settings '{"disableAllHooks": true}'` でフックを切るよう勧めている [1]（Workspace trust）。公開する手順の読者に伝える価値がある。
- 公式の推奨: 入力の検証と無害化（入力データを信用しない）、シェルの変数は必ず引用符で囲む、`..` を含むパスを拒否する（パストラバーサル）、スクリプトは絶対パスで指定する、`.env`・`.git/`・鍵などの機微なファイルは扱わない [1]（Security best practices）。
- フックの入力にプロンプト・コマンド・ファイルの中身・パスが含まれうること（1-2）は、公式のページの入力の説明から読み取れる事実で、「中身を記録・送信しない」という元アイデアの方針は、アバターのスクリプトの側で守る必要がある（フックの仕組みが自動で守ってくれるわけではない）。
- 動作確認・不具合の調査の方法として、`claude --debug-file <path>` でフックの実行のログを書き出せる [1]（Debug hooks）。ただしログには、フックのコマンドや出力が残りうるので、公開しない。

### 1-7. 公式ドキュメントで確かめられなかったこと（未確認）

- `Notification` の `message` の全文の一覧（例として `"Claude needs your permission"` が載っているのみ）。`notification_type` で区別できるので、アバターの設計には不要と考える。
- 設定ファイルの置き場所ごとの優先順位・読み込みの規則（ユーザー・プロジェクト・ローカル）。`hooks` の設定の書き方（入れ子の形）は [1] の例で確認できたが、複数の置き場の関係は、設定のページ（settings）を別に読む必要がある。
- `UserPromptSubmit` が「Claude が自分で始めたターン」でも発火するのが、どういうターン（定期実行・バックグラウンドの再開など）かの具体。アバターでは、ユーザーが打っていないのに「考え中」に変わることがありうる、という点だけを記録しておく。
- `Stop` と `SubagentStop`、`PostToolBatch` を組み合わせたときの、実際の発火の順序（並列のツール・複数のサブエージェントがあるときに、アバターの状態がどう遷移するか）。実機で確かめる必要がある。
- `Interrupt` 以外の経路でターンが途中で終わる場合（コンテキストの上限・強制終了など）の、`Stop` の発火の有無。
- 各イベントの正確な JSON のスキーマの全体（取得の道具が要約で返したため、原文の完全な項目の一覧との突き合わせは、実装の前に必要）。特に `tool_response` の形（ツールごとに異なる）。
- `http` 形式のフックの、宛先の制限（ローカルホストへの送信の可否や、設定の項目）。
- 版の条件のうち、手元の Claude Code の版で使えるか（`Interrupt` は v2.1.335 以降、`onFailure` は v2.1.295 以降、`scratchpad_dir` は v2.1.257 以降）。手元の版は確認していない。
- 実行したときの Windows での挙動（コンソールのウィンドウが一瞬開くか、起動時間はどの程度か）。公式の記述はない。

## 2. ツール・素材・音声の利用条件

元アイデアの懸念点（ライセンス・公開）に答えるため、10 候補の利用条件を「ツール本体」「成果物」「付属・配布の素材」に分け、リポジトリでの再配布とクレジット表記の要否を、一次情報（公式サイト・公式のライセンス文・公式のリポジトリ）だけで調べた。調査日は 2026-12-12。主張ごとに出典の番号を付け、出典の文は自分の言葉で要約した（短い引用だけ「」で示す）。ページの取得は、公式サイトが自動取得を断る（403）ことがあり、Blender・Inkscape・VRoid の公式ページの多くを読めなかった。読めなかった項目は 2-4 に回し、表では「未確認」と書く。ページを読む道具が小さなモデルの要約で返すため、条文の細部は、使う前に原文で再確認することを勧める。

### 2-1. 一覧表

| 候補 | ツール本体 | 成果物 | 付属・配布の素材 | リポジトリでの再配布 | クレジット表記 |
|---|---|---|---|---|---|
| Krita | GPL v3。商用を含むどんな目的でも無料 [2] | 作ったものは作者だけの財産 [2] | 同梱ブラシ等の条件は未確認 | 成果物: 公式が制限を書いていない（自作のため）。ツール自体の再配布は GPL の条件 [2] | 公式の記述なし（要求の記載を確認できず） |
| Inkscape | GPL（ソースは GPL-2.0-or-later、完成したバイナリは GPL-3.0-or-later）[3][4]。商用可否の明記は未確認 | 公式の記述は未確認（一般の GPL の考え方は 2-2） | 一部に CC0・LGPL・MPL 等が混在 [3]。シンボル・テンプレートは未確認 | 未確認 | 未確認 |
| Live2D（Cubism Editor） | 無償版（FREE）は、年間売上 1,000 万円未満の個人・小規模事業者なら商用も可。それ以外は非商用・監修用のみ [8][9] | EULA は成果物の所有を明記しない。出力ファイルは、許諾の種類ごとの用途の範囲内でのみ使える [9] | サンプルモデルは Free Material 規約。素材の第三者への再配布は原則禁止。Live2D オリジナルキャラクターは利用目的の範囲で頒布できる（キャラクターごとの規約に従う）[10] | 公開リポジトリへの配置を明確に許す条文は無い [10] | EULA に出力物のクレジットの要求はない [9]。サンプルモデルは、キャラクターごとの規約が指す著作権表示が要る [10] |
| Live2D（Cubism SDK） | 開発・試用は無償。公開（リリース）には許諾が要るが、個人・小規模事業者は免除されうる（ただし拡張型アプリは対象外）[11][12] | 派生物（作ったアプリ）の権利は利用者のもの [12] | Cubism Core の再配布は定められた範囲のコードだけ [12] | Cubism Core は、公開リポジトリへの配置を明記して許す記述なし（一般の頒布制限に当たりうる）[12] | 一般的なクレジットの要求は無い [12] |
| Inochi2D（Creator・Session） | どちらも BSD-2-Clause [13][14] | モデル・出力の権利の記述なし [13][16] | 例のモデルはモデルごとに表示が違う（Aka・Midori は「Creative Commons 4 - Attribution」）[15] | 例のモデル: 表示は CC 表示だが、再配布の明記なし [15] | 例のモデルは作者の表示が要る（CC の表示条件）[15] |
| Blender | GPL。他のライセンスでは配布されない [5] | Blender 公式の記述は未確認。GPL 全般では、利用者の作ったデータの出力に作者の権利は及ばないとされる [6] | 同梱のデモ・アセットの条件は未確認 | 未確認 | 未確認 |
| VRoid Studio | 未確認（公式ページを読めなかった） | 未確認 | 未確認 | 未確認 | 未確認 |
| three.js | MIT [17] | 組み込んだプログラムを配るとき、著作権表示と許諾文を含める [17] | — | 同上（ライセンス表示を残す） | 表示（著作権表示と許諾文）が要る [17] |
| @pixiv/three-vrm | MIT（pixiv Inc.）[18][19] | 同上 [19] | VRM モデルの条件はモデル側のメタ情報で決まる（このページには記載なし）[18] | 同上 | 表示（著作権表示と許諾文）が要る [19] |
| Godot | MIT [7] | 作ったゲームは作者だけが著作権者で、好きなライセンスにできる [7] | ロゴ・アイコン等の条件は公式のこのページに記載なし [7] | ゲームを配るとき、Godot の著作権表示と許諾文を文書かクレジットに含める [7] | 要る（同上。godotengine.org/license へのリンクでも足りるとされる）[7] |
| VOICEVOX | ソフトの規約: 商用・非商用とも利用可。ソフトの無断再配布・逆コンパイル等は禁止 [20]。エディタのコードは LGPL v3 と、公開不要な別ライセンスの二重 [21] | 作った音声は、各音声ライブラリ（キャラクター）の規約に従う [20] | キャラクターごとの規約がある。例: ずんだもんは商用可・クレジット必須（例「VOICEVOX:ずんだもん」）・用途の禁止あり [22] | 音声の再配布: 他者に許諾するときは規約の遵守を義務づける [20]。ソフト本体の再配布は禁止 [20] | 要る（VOICEVOX を使ったと分かる表記 [20]。形式はキャラクター側の規約 [22]） |
| Piper | エンジンは GPL-3.0-or-later [23][24] | 声のモデルごとの条件に従う。この項目を一般化した断定は公式にもない [24] | 声のモデルごとに条件が違う。各声の MODEL_CARD を見る [24][26] | 声を配るときは MODEL_CARD を付けるよう公式が書く [24]。リポジトリ置き場は未確認 | 声による（hifi_tts_92 系は表示が要る [24]） |

VRoid Studio と Blender の推定は 2-2 の各節にある（公式以外の情報による）。

### 2-2. 候補ごとの詳細

#### Krita
- 本体は GPL v3。公式は「商用の作品の制作を含め、どんな目的でも自由に使える」と述べ、「作ったものは作者だけの財産」で使い方に制限がないとする [2]。
- 売る・改変して配るときの条件がある。商標を財団が持つため、Krita を売るにはアイコンと名前を変えて自分でビルドする必要があり、改変した実行ファイルを配るなら変更を GPL で公開する [2]。このプロジェクトは Krita 自体を配らず、作った画像だけを置く想定なので、この条件は関わりにくいが、事実として記す。
- 同梱のブラシ・テクスチャ等の素材のライセンスは確かめられなかった（2-4）。公式のドキュメントのページ自体は GFDL 1.3+ だが、これは文書の条件で、素材の条件ではない [27]。

#### Inkscape
- ソースの大部分は GPL-2.0-or-later、完成したバイナリは GPL-3.0-or-later。一部に、CC0（JavaScript の補助）・LGPL・MPL・GIMP 由来のファイルがある [3]。公式の「概要」のページは GPL の Free and Open Source Software と書くが、商用利用を明示しない [4]。
- 作った SVG の権利・条件は、公式の記述を読めなかった。公式の README は、Creative Commons のメタデータに対応するとだけ述べる [28]。
- 同梱のシンボル・テンプレート・パレットの条件は未確認。

#### Live2D（Cubism Editor と Cubism SDK）
- Editor の無償版: 商用でも使えるのは、直近の年間売上が 1,000 万円未満の個人・小規模事業者（と教育機関）。それ以外は、非商用か監修の目的だけ [8][9]。売上が基準に達したら、その時点で版を切り替える [9]。
- Editor の無償版の制限（出力）: 画像・GIF は 1280×720 まで、動画は 1280×720 まで（ロゴ表示の推奨あり）、テクスチャは 2048px まで 1 枚、ランタイムモデルのトラックの「保存と出力」は使えない [8]。ここでの `moc3` の書き出しの可否は、この表からは分からなかった（2-4）。
- 成果物: EULA は「作った作品が利用者のもの」とは書かない。出力ファイルは、許諾の種類で定めた用途の範囲を超えて使えない [9]。製品表示・商標・著作権表示を消したり変えたりできない [9]。
- SDK: 開発と試用は無償で、公開するときに「公開許諾」が要る。個人・小規模事業者はその許諾と支払いを免除されうるが、「拡張型アプリ（Expandable Application）」は免除の対象外で、事前の申請と審査が要る [11][12]。拡張型の定義は、追加・組み合わせのファイルで無限の数のモデルを作れる派生物で、例に「アバター」「配信アプリ」「動画生成」が挙がる [12]。このプロジェクトのアバターのアプリが、公開の形によってこれに当たるかは、要確認（どちらとも断定しない）。
- SDK を使った派生物（作ったアプリ）の権利は利用者のもの [12]。ただし、Live2D は公開した派生物を使用例として公表できる [12]。
- Cubism Core（SDK の独自ライセンス部分）の再配布は、Live2D が指定した範囲のコード（`RedistributableFiles.txt` など）だけ、エンドユーザーに派生物を渡すためにだけ許される [12]。公開リポジトリへの配置は規約に明記がなく、一般の頒布の制限に当たりうる。入手先を示す形にするのが、この明記のなさに合う（判断はユーザー）。
- 付属のサンプルモデル（Free Material 規約）: 素材の全部または一部を第三者へ再配布することは禁じられる（4.1.1）。例外として、Live2D オリジナルキャラクターは、利用目的の範囲に限って使用・改変・頒布できる（2.1.3）。ただし各キャラクターのダウンロードページの規約に従う（その規約は読んでいない）。改変にも制限がある。公開リポジトリへ生のモデルファイルを置くことを明確に許す条文は無い。キャラクターごとの規約が別にあり、サンプルの音声データは、特に許可がなければ使用・改変・頒布できない [10]。日本語版が優先される [10]。
- クレジット: Editor の出力に表記の要求はない [9]。SDK にも一般的なクレジットの要求はない [12]。Live2D の商標を派生物の名前に使うには公開許諾が要り、Live2D の公認と誤解させる使い方は禁止 [12]。

#### Inochi2D
- Inochi Creator、Inochi Session、ライブラリは、いずれも BSD-2-Clause のリポジトリ [13][14][16]。ブランドの画像（ロゴ等）の著作権は Inochi2D プロジェクトにあり、再パッケージするときはブランドを外した「素の」ビルドを求められる [13]。
- Session は VTuber 向けの公式ツールだが、開発の途中で本番向けではない、と README が述べる [14]。
- Creator で作ったモデル・出力の権利について、公式のリポジトリの README に記述はない [13][16]。
- 例のモデル（Aka・Midori）は、seagetch によるデザインとリギングで、リポジトリは「Creative Commons 4 - Attribution」と表示する。リポジトリは Git LFS の参照で、リポジトリ自体を取得せず、Inochi Creator・Session を入手したのと同じページから入手するよう案内する [15]。版（4.0）と全文は確認していない。

#### Blender
- 公式のリポジトリの COPYING は、Blender は GNU GPL で、GPL 以外のライセンスでは提供されないと述べる [5]。Blender 公式サイトの「ライセンス」のページ・マニュアル・FAQ は取得できなかった（403）。
- 成果物（レンダー・モデル・書き出したデータ）の扱いは、Blender 自身の記述を確かめられなかった。参考として、GPL を出した FSF は、GPL のプログラムの出力に作者は権利を主張できず、出力は利用者のデータなら利用者のものとし、プログラム自身の文章の大きな部分が出力にコピーされる場合だけ作者が関わる、と述べる [6]。これは GPL 全般の公式の見解で、Blender 固有の記述ではない。
- 同梱のデモファイル・アセット・Python スクリプトの扱いは未確認。

##### 推定（公式以外の情報による。未確認）
公式のページで確かめていない。段階3（3D 化）の前に公式で確かめ直す。

- 2つ以上の独立した情報源で一致したと言える項目は、無かった。以下はすべて「情報源が1つだけ」で、推定としても確からしさは低い。
- 成果物の権利（情報源が1つだけ）: Blender Market（現 Superhive Market）の解説は、GPL のプログラムのコードのライセンスは、そのプログラムの出力（画面の記録・動画など）には及ばない、という FSF の考え方を引いている。例外として、プログラムが自分の文章や絵を画面いっぱいに出す場合はその著作権が出力に及ぶ。FSF の FAQ（2025-04-07 更新と記載）の引用で、Blender 固有の記述ではない [31]。
- Blender 公式の FAQ・マニュアルの内容（原文は取得できず、検索結果の要約だけで見た。情報源として数えない）: 成果物（`.blend` や画像・動画）は利用者のもので、GPL は Blender 本体にだけ及び、商用利用も想定している、と書かれているらしい [33]。公式の原文で確かめるまで、事実として扱わない。
- 同梱アセット（情報源が1つだけ。原文は取得できず、検索結果の要約だけ）: リリースに同梱する Essentials のアセットは CC0 とされる。デモファイルのページは、ファイルごとに CC0・CC-BY・CC-BY-SA が混在するらしい [34]。
- 書かなかったこと: 成果物（モデル・レンダー）の商用利用の可否について、公式以外で Blender 固有の記述を2つ以上読めなかった。ブラウザで公式を読んで確かめる。Wikipedia [32] は、本体のライセンス（GPLv2 以降。バイナリは GPLv3 以降）を述べるが、成果物の扱いは述べない。

#### VRoid Studio
- 公式サイト・規約・ヘルプのページが自動取得を断り（403）、利用規約の中身を読めなかった。ツール本体・成果物（モデルの商用利用・クレジット）・同梱の素材（サンプルモデル・衣装・髪型）のすべてが未確認。使う前に、VRoid の公式の利用規約を読む必要がある。

##### 推定（公式以外の情報による。未確認）
公式のページで確かめていない。段階3（3D 化）の前に公式で確かめ直す。

- 2つ以上の独立した情報源で一致したと言える項目は、無かった。以下はすべて「情報源が1つだけ」。
- ツール本体と成果物（情報源が1つだけ）: Impress の窓の杜の記事（2021-11-01）は、Windows・Mac 版を公式サイトと Steam から無料でダウンロードでき、作ったモデルは商用・非商用を問わず使えるライセンスだと述べる [29]。2021 年の記事で、規約は変わりうる。クレジット表記の要否は、この記事に記載がない。
- VRoid Hub の仕組み（情報源が1つだけ）: Mogura VR の記事（2019-01-31）は、VRoid Hub のライセンスでは商用利用を法人と個人で分けて設定でき、不許可にすると誰も商用利用できないと述べる。クレジット表記も項目として扱われる。これは Hub に載せたモデルの設定の話で、Studio 本体の規約ではなく、プリセットには触れない [30]。
- 同梱のプリセット（原文は取得できず、検索結果の要約だけ。情報源として数えない）: 公式ガイドラインでは、自作のテクスチャ・髪のメッシュの権利は作った人にあり、本体に入っているモデル・衣装のメッシュなどのプリセットは pixiv 社のコンテンツとされるらしい [33]。公式の原文で確かめるまで、事実として扱わない。
- 書かなかったこと: クレジット表記の要否、同梱の髪型・衣装・テクスチャを使ったモデルを公開リポジトリに置いてよいか（再配布の扱い）。公式以外で信頼できる記述を2つ以上見つけられなかった。BOOTH の個人の配布物の規約は作者ごとに違い、VRoid Studio 本体の条件の根拠にならないので使わなかった。

#### three.js と @pixiv/three-vrm
- three.js は MIT。著作権表示と許諾文を、ソフトウェアの全コピーまたは大部分に含めること、が条件 [17]。
- @pixiv/three-vrm も MIT（pixiv Inc.、2019-2026）。条件は同じ [19]。
- three-vrm のリポジトリのページは、VRM モデルのライセンスを扱わない。表示するモデルの条件は、そのモデルのメタ情報・配布元の規約で決まる（このページでは確かめていない）[18]。サンプルのモデルの条件も、このページには記載がない [18]。
- 組み込んだプログラムを公開するときは、使ったライブラリ（とその依存）の MIT の表示を、配布物かドキュメントに含める。

#### Godot
- エンジンは MIT（別名 Expat）。目的を問わず使い、改変し、商用・独自のライセンスで配れる [7]。
- 作ったゲームの内容はエンジンのライセンスの対象外で、作者だけが著作権者として、好きなライセンスにできる [7]。
- ゲームにはエンジンのコピーが入るので、著作権表示と許諾文を文書のどこかに含める。godotengine.org/license へのリンクを文書かクレジットに置けば足りる、と公式が述べる [7]。第三者のライブラリは、それぞれのライセンスで、一覧は COPYING.txt にある [7]。
- ロゴ・アイコン等の同梱素材の条件は、このページに記載がない [7]。

#### VOICEVOX
- 構造は 2 段: (1)ソフトの利用規約（商用・非商用とも可、VOICEVOX を使ったと分かるクレジット表記が必要、ソフトの無断再配布・逆コンパイル・その方法の公開・第三者への害・公序良俗に反する行為が禁止）と、(2)音声ライブラリ（キャラクター）ごとの規約。作った音声を使うときは、各ライブラリの規約に従う、と規約のページが述べる [20]。キャラクターごとの規約は、ソフトの規約のページには書かれていない [20]。
- 音声の再配布: 他者に利用を許諾するときは、その相手にも規約の遵守を義務づける [20]。
- 代表例（ずんだもん）: 商用・非商用とも可。クレジット必須で、例は「VOICEVOX:ずんだもん」。動画サイトでは説明欄か画面のクレジット、アプリでは紹介の画面など見つけやすい場所に出す。クレジットなしの商用は有償の別契約（キャラクターごとに 40 万円と消費税）。禁止の用途は、公序良俗に反するもの・政治や宗教の活動・情報商材・虚偽や誤解を招く内容・成人向けの事業・反社会的勢力など [22]。キャラクターが違えば条件も違いうるので、使うキャラクターごとに確かめる。
- ソフトのコード: エディタは LGPL v3 と、ソースの公開が不要な別のライセンスの二重ライセンス [21]。エンジンのライセンスは、読んだページに記載がなかった。
- 確かめ方: 公式サイト（利用規約のページと各キャラクターの規約）を見る。アプリ内の規約・各キャラクターの配布元のページにも書かれている（この点は未確認）。

#### Piper
- エンジンは GPL-3.0-or-later。この付与は、リポジトリのコードにだけ及ぶ [23][24]。公式は、声のモデルには何の許諾も与えず、権利は各声の学習データと学習した人に由来する、と書く [24]。以前の rhasspy/piper の版・ライセンスは確認していない。
- 声ごとの確かめ方: 各声に `MODEL_CARD` があり、その「License」欄は、その声のデータセットの条件だけを示す。「Training」欄が元の声（ベース）を挙げていれば、元の MODEL_CARD を、「Trained from scratch」の声までたどる。`.onnx.json` や `voices.json` にライセンスの情報はないので、声を再配布するなら MODEL_CARD を付ける [24]。
- 商用の注意: lessac の声から派生した声が多く、その学習データのライセンスは研究用途に限る、とされる。新しいベースの rdh は CC0、hifi_tts_92 は CC BY 4.0（この系統は表示が要る）。学習済みのモデルが学習データの派生物かは未解決で、公式は立場を示さず、商用の利用者に弁護士への相談を勧める。COMMERCIAL_USE.md が、全系統で緩いライセンスの録音の声を挙げる [24]。
- 代表例: en_US の lessac（medium）の MODEL_CARD は、Blizzard 2013 Lessac コーパスを挙げ、そのライセンスの別ページへのリンクを示す。このページに表示の条件は書かれていない。piper-voices のリポジトリ自体は MIT の表示 [25][26]。コーパス側のライセンスは確認していない。

### 2-3. このプロジェクトの方針と照らした要点

方針: ツールは商用利用が無料。リポジトリに入れる素材は自作か、再配布が明確に許されたものだけ。再配布できないものは入れず入手先を示す。事実の整理にとどめ、選ぶ推奨はしない。

- **ツール本体が、商用でも無料と明記されて読めたもの**: Krita（どんな目的でも）[2]、Godot・three.js・three-vrm（MIT）[7][17][19]、VOICEVOX（商用・非商用とも）[20]。Inochi2D は BSD-2-Clause [13][14]。Blender・Inkscape は GPL だが、商用利用の明記は読めなかった [4][5]。Piper は GPL-3.0-or-later のエンジンだが、声は別 [24]。
- **条件付きのもの**: Live2D は、無償版でも年間売上が 1,000 万円未満の個人・小規模なら商用可、という売上の条件がある [8][9]。SDK は、公開に許諾が要り、拡張型アプリは免除の対象外 [11][12]。
- **成果物が作者のものと読めたもの**: Krita [2]、Godot [7]、Live2D SDK の派生物 [12]。Live2D Editor は所有を明記せず、用途の範囲の制限がある [9]。VOICEVOX の音声は、キャラクターの規約に従い、クレジットが要る [20][22]。Piper の声は、声ごとの系統の確認が要る [24]。
- **公開リポジトリに置いてよいと明記されたもの**: 今回の一次情報では、素材・成果物の公開リポジトリへの再配布を明確に許す記述は、見つからなかった（Inochi2D の例のモデルの CC 表示も、再配布の明記はない [15]）。MIT・BSD の 3 つのライブラリは、表示を残せば再配布できる [17][19]（BSD-2 の条件の細目は未確認）。自作の画像・モデル・音声は、使ったツールの成果物の条件と、素材の条件の両方が前提になる。
- **入手先を示す形が合うもの**: Cubism Core [12]、Live2D のサンプルモデル [10]、Inochi2D の例のモデル（公式がリポジトリでなく配布ページを案内）[15]、VOICEVOX 本体（無断の再配布は禁止）[20]、Piper の声（MODEL_CARD を付けて、系統の確認が前提）[24]。
- **クレジット表記が要るもの**: VOICEVOX（音声ごと）[20][22]、MIT・BSD のライブラリと Godot（表示の保持）[7][17][19]、Piper の hifi_tts_92 系の声 [24]、Inochi2D の例のモデル（CC 表示）[15]、Live2D のサンプルモデル（キャラクターの規約が指す表示）[10]。
- **規約が複数の層になっているもの**: VOICEVOX はソフトの規約＋キャラクター別の規約、Piper はエンジンの GPL＋声ごとの MODEL_CARD、Live2D は Editor の EULA＋SDK の規約＋サンプルの Free Material 規約＋キャラクター別の規約、と、いずれも複数の層になっている。

### 2-4. 確かめられなかったこと（未確認）

- VRoid Studio の全項目（公式の利用規約・ヘルプのページが自動取得を断った）。点検のときに、ガイドラインのページと Blender の「License」のページの取得をもう一度試したが、どちらも 403 だった。ブラウザで人が読んで確かめる必要がある。
- Blender 公式の、成果物・同梱アセット・Python スクリプトの扱い（公式サイトとマニュアルが 403）。GPL 全般の見解（[6]）は、FSF の FAQ の前半だけ読み、Blender 固有の記述は確認していない。
- Inkscape の商用利用の明示、成果物（SVG）の扱い、同梱のシンボル・テンプレート・パレットの条件（公式の「ライセンス」のページが 403）。
- Krita の同梱ブラシ・テクスチャ・パターンの条件。
- Live2D: `moc3` や「モデルの書き出し」が無償版で可能か。EULA・規約は要約で読んだため、成果物の権利・サンプルモデルの再配布について、要約が条文を省いた可能性がある（原文の再確認が要る）。キャラクターごとのサンプルモデルの個別規約。Cubism SDK の同梱サンプルの条件。このアバターのアプリが「拡張型アプリ」に当たるか（公開の形で変わる）。
- Inochi2D: 例のモデルの CC の版と全文、モデル・出力の権利、Creator・Session の同梱アセットのライセンス、BSD-2-Clause の全文。
- three-vrm・three.js: 依存ライブラリのライセンス、同梱サンプルの条件。VRM モデル自体のライセンスの仕組み（VRM の仕様側）。
- VOICEVOX: エンジンのライセンス、ずんだもん以外のキャラクターの規約、公式の「利用規約」の一部のページを要約で読んだことによる細部の差。クレジットの書式の公式の規定（ソフト側のページは書式を指定しない）。
- Piper: 以前の rhasspy/piper のライセンスと状態、lessac のコーパス（Blizzard 2013）の原文のライセンス、COMMERCIAL_USE.md の中身、日本語の声があるか。
- Godot: ロゴ・アイコン・同梱素材の条件。

## 出典

| 番号 | ページ名 | URL | 取得日 |
|---|---|---|---|
| [1] | Claude Code Docs「Hooks reference」 | https://code.claude.com/docs/en/hooks | 2026-12-12 |
| [2] | Krita「License」 | https://krita.org/en/about/license/ | 2026-12-12 |
| [3] | Inkscape（GitLab）COPYING | https://gitlab.com/inkscape/inkscape/-/raw/master/COPYING | 2026-12-12 |
| [4] | Inkscape「About」 | https://inkscape.org/about/ | 2026-12-12 |
| [5] | Blender 公式リポジトリ COPYING | https://projects.blender.org/blender/blender/raw/branch/main/COPYING | 2026-12-12 |
| [6] | GNU「Frequently Asked Questions about the GNU Licenses」 | https://www.gnu.org/licenses/gpl-faq.html | 2026-12-12 |
| [7] | Godot Engine「License」 | https://godotengine.org/license/ | 2026-12-12 |
| [8] | Live2D「Cubism Editor 機能比較（FREE と PRO）」 | https://www.live2d.com/en/cubism/comparison/ | 2026-12-12 |
| [9] | Live2D「Editor Software License Agreement」 | https://www.live2d.com/eula/live2D-editor-software-license-agreement_en.html | 2026-12-12 |
| [10] | Live2D「Free Material License Agreement」 | https://www.live2d.com/eula/live2d-free-material-license-agreement_en.html | 2026-12-12 |
| [11] | Live2D「SDK License」 | https://www.live2d.com/en/sdk/license/ | 2026-12-12 |
| [12] | Live2D「Proprietary Software License Agreement」 | https://www.live2d.com/eula/live2d-proprietary-software-license-agreement_en.html | 2026-12-12 |
| [13] | Inochi2D「inochi-creator」（GitHub） | https://github.com/Inochi2D/inochi-creator | 2026-12-12 |
| [14] | Inochi2D「inochi-session」（GitHub） | https://github.com/Inochi2D/inochi-session | 2026-12-12 |
| [15] | Inochi2D「example-models」（GitHub） | https://github.com/Inochi2D/example-models | 2026-12-12 |
| [16] | Inochi2D「inochi2d」（GitHub） | https://github.com/Inochi2D/inochi2d | 2026-12-12 |
| [17] | three.js LICENSE（GitHub） | https://github.com/mrdoob/three.js/blob/dev/LICENSE | 2026-12-12 |
| [18] | pixiv「three-vrm」（GitHub） | https://github.com/pixiv/three-vrm | 2026-12-12 |
| [19] | pixiv「three-vrm」LICENSE | https://github.com/pixiv/three-vrm/blob/dev/LICENSE | 2026-12-12 |
| [20] | VOICEVOX「利用規約」 | https://voicevox.hiroshiba.jp/term/ | 2026-12-12 |
| [21] | VOICEVOX「voicevox」README（GitHub） | https://github.com/VOICEVOX/voicevox/blob/main/README.md | 2026-12-12 |
| [22] | 東北ずん子・ずんだもんプロジェクト「音声ライブラリ規約」（ずんだもん） | https://zunko.jp/con_ongen_kiyaku.html | 2026-12-12 |
| [23] | Open Home Foundation「piper1-gpl」（GitHub） | https://github.com/OHF-Voice/piper1-gpl | 2026-12-12 |
| [24] | piper1-gpl「docs/LICENSING.md」 | https://github.com/OHF-Voice/piper1-gpl/blob/main/docs/LICENSING.md | 2026-12-12 |
| [25] | rhasspy「piper-voices」README（Hugging Face） | https://huggingface.co/rhasspy/piper-voices/blob/main/README.md | 2026-12-12 |
| [26] | rhasspy「piper-voices」en_US lessac medium MODEL_CARD | https://huggingface.co/rhasspy/piper-voices/blob/main/en/en_US/lessac/medium/MODEL_CARD | 2026-12-12 |
| [27] | Krita Manual「File Formats」（文書の条件の確認用） | https://docs.krita.org/en/general_concepts/file_formats.html | 2026-12-12 |
| [28] | Inkscape（GitLab）README | https://gitlab.com/inkscape/inkscape/-/raw/master/README.md | 2026-12-12 |
| [29] | Impress Watch（窓の杜）VRoid Studio の記事（公式以外）。記事の日付 2021-11-01 | https://forest.watch.impress.co.jp/docs/news/1363007.html | 2026-12-12 |
| [30] | Mogura VR「VRoid Hub」の記事（公式以外）。記事の日付 2019-01-31 | https://www.moguravr.com/vroid-hub-3/ | 2026-12-12 |
| [31] | Superhive Market（旧 Blender Market）サポート「Understanding the GNU GPL License」（公式以外） | https://support.superhivemarket.com/article/247-understanding-the-gnu-gpl-license | 2026-12-12 |
| [32] | Wikipedia「Blender (software)」（公式以外） | https://en.wikipedia.org/wiki/Blender_(software) | 2026-12-12 |
| [33] | （公式以外）検索結果の要約だけで見た、VRoid Studio のガイドライン・Blender の FAQ とマニュアルの内容。原文は 403 で取得できず未読 | https://vroid.com/en/studio/guidelines ・ https://www.blender.org/support/faq/ | 2026-12-12 |
| [34] | （公式以外）検索結果の要約だけで見た、Blender の同梱アセットのリポジトリとデモファイルのページの内容。原文は未読 | https://projects.blender.org/blender/blender-assets ・ https://www.blender.org/download/demo-files/ | 2026-12-12 |

[1] の本文中の節の見出しは、本文の各主張の末尾に括弧で示した。取得は、ページを読む道具（WebFetch）が小さなモデルで要約して返す形で、ページ全体（約 30 万字）を範囲を分けて複数回読んだ。要約を通しているため、細かい条件の書きぶりは原文との差がありうる。

2026-12-12 に、設計に関わる 12 の主張（`Interrupt` とその版の条件、`Stop`・`StopFailure`、`notification_type`、`PostToolUseFailure`、`PermissionRequest`、共通の項目、`SessionEnd` の時間の枠、`async`、`shell`・`args`、タイムアウト、ワークスペースの信頼、終了コード）を、別の担当が原文の文と突き合わせて点検した。11 は原文と一致した。`SessionEnd` の時間の枠の上限の書き方を直し、`idle_prompt` の条件を補った。

2026-12-12 に、調査②の主な主張（Krita の条件、Live2D の売上の条件・出力の所有・拡張型アプリの定義・サンプル素材の再配布、Inochi2D の例のモデル、Godot、VOICEVOX とずんだもんの規約、Piper の声のライセンス）を、別の担当が原文の文と突き合わせて点検した。原文と食い違うものは無かった。Live2D のサンプル素材の再配布にオリジナルキャラクターの例外を補い、Inochi2D の例のモデルの入手先の言い方を原文に合わせた。
