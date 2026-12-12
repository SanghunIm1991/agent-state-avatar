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

## 出典

| 番号 | ページ名 | URL | 取得日 |
|---|---|---|---|
| [1] | Claude Code Docs「Hooks reference」 | https://code.claude.com/docs/en/hooks | 2026-12-12 |

[1] の本文中の節の見出しは、本文の各主張の末尾に括弧で示した。取得は、ページを読む道具（WebFetch）が小さなモデルで要約して返す形で、ページ全体（約 30 万字）を範囲を分けて複数回読んだ。要約を通しているため、細かい条件の書きぶりは原文との差がありうる。

2026-12-12 に、設計に関わる 12 の主張（`Interrupt` とその版の条件、`Stop`・`StopFailure`、`notification_type`、`PostToolUseFailure`、`PermissionRequest`、共通の項目、`SessionEnd` の時間の枠、`async`、`shell`・`args`、タイムアウト、ワークスペースの信頼、終了コード）を、別の担当が原文の文と突き合わせて点検した。11 は原文と一致した。`SessionEnd` の時間の枠の上限の書き方を直し、`idle_prompt` の条件を補った。
