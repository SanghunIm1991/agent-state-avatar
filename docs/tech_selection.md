# 技術選定の調査

> 研究用の記録です。アプリを使うだけなら、読む必要も変える必要もありません。使う人は、[README](../README.md) の「始め方」から始めてください。

元アイデア（`docs/idea_origin.md`）の「技術選定で調べること」を、公式ドキュメントの一次情報だけで調べた結果をまとめる。調査日は 2026-12-12。主張ごとに出典の番号（末尾の「出典」の一覧）を付けている。出典の文は丸写しせず、自分の言葉で要約した。ただし VRoid Studio と Blender の一部は、ユーザーの判断で公式以外の情報による推定を区別して載せた（2-2 の「推定」の節。QA表 2026-12-12）。調査④は、各 OSS の公式のリポジトリ自身を一次情報とした（4 の冒頭）。節5の 5-5 は、公式の文書に加えて Tauri の公式のリポジトリの issue を読み、メンバーの発言だけを Tauri の見解として扱った（5-5 の冒頭）。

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

- `permission_prompt`: ツールの使用などの承認待ち（待ちが約 6 秒続いたとき。端末では、キーを打つたびに待ち時間を数え直す。2026-12-20 に公式の文書で確認）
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
- **非同期**: コマンド形式で `"async": true` を付けると、Claude を待たせずにバックグラウンドで動く。非同期のフックは、動作の制御（`decision`・`continue` など）ができない。バックグラウンドになった後は `timeout` が適用されない（`asyncRewake` は適用される）。`claude -p` では、終わっていない非同期のフックはセッションの終わりに強制終了される [1]（Run hooks in the background）。アバターは状態を受け取るだけなので、`async` にして Claude を遅らせない作りにしやすい。ただし、`Interrupt` では `async` は無視される（2026-12-20 に公式の文書で確認）。
- **出力が Claude Code の動作に影響する条件**: 終了コード 0 は成功。2 は、ブロックできるイベントでブロック（`PreToolUse` は、JSON で `allow` を返しても、終了コード 2 ならブロックされたまま）。それ以外の非 0 は、ブロックしないエラー（`onFailure: "block"` を設定した場合を除く。v2.1.295 以降）。標準出力のプレーンテキストが Claude の文脈に入るのは、`UserPromptSubmit`・`UserPromptExpansion`・`SessionStart`・`PostModelSwitch` だけ [1]（Exit code output）。状態を送るだけのフックは、何も出力せず終了コード 0 で終わらせれば、Claude の動作に影響しない。`Notification`・`StopFailure`・`Interrupt` は、出力・終了コードの効果がほぼ無い（ブロックも変更もできない）[1]（各イベントの節）。`Stop` は、終了コード 2 で応答を続けさせてしまう（連続 8 回が上限）ので、アバターのフックは終了コード 2 を返さない [1]（Stop）。
- **Windows**: 公式は、Windows で `"shell": "powershell"` を指定してフックを PowerShell で動かす方法を載せている。PowerShell 7 以降の `pwsh.exe` を自動で見つけ、無ければ `powershell.exe`（Windows PowerShell 5.1）に戻る。プロジェクトのフォルダの参照は `${CLAUDE_PROJECT_DIR}` か `$env:CLAUDE_PROJECT_DIR` と書く（素の `$CLAUDE_PROJECT_DIR` は PowerShell で空になる）[1]（Windows PowerShell tool）。別の節の例には、`powershell.exe -NoProfile -ExecutionPolicy Bypass -File <script>` の形もある [1]（PreModelSwitch・Elicitation の例）。実行ポリシーの `Bypass` は、実行ポリシーの緩和を伴うので、採る場合は慎重に判断する。
- **設定ファイル**: フックは設定ファイルの `hooks` に書く（イベント名 → matcher → hooks の配列の入れ子）[1]（Matcher syntax の例）。設定ファイルの置き場の違い（ユーザー・プロジェクト・ローカル）は、2026-12-13 に確かめた（次の 1-5-2）。

#### 1-5-2. 設定ファイルの置き場と、フックの配り方（2026-12-13 に追加）

- **置き場ごとの範囲**: `~/.claude/settings.json`（ユーザー）のフックは、その PC のすべてのプロジェクトで動く（"A user-level hook applies in all projects"）。`.claude/settings.json`（共有のプロジェクトの設定）はそのプロジェクトだけで、リポジトリにコミットして共有できる。`.claude/settings.local.json`（手元だけのプロジェクトの設定）はそのプロジェクトだけで、共有しない。ほかに、組織が配る設定と、プラグインの `hooks/hooks.json`（プラグインを有効にしたとき）がある [1]（フックの置き場の表）[88]。
- **合わさり方**: 置き場の違うフックは、上書きし合わずに合わさる。同じフックを複数の設定ファイルに書いても 1 回だけ動く [1]。
- **プラグインで配る**: フックはプラグインに同梱して配れる。プラグインが動かすものは、使う人の権限で動く [89]。
- **`args` の中の変数**: `${CLAUDE_PLUGIN_ROOT}` などのパスの置き換えは、`command` と `args` の各要素に行われる。`CLAUDE_PROJECT_DIR` は環境変数としても渡される。`args` の中で `${CLAUDE_PROJECT_DIR}` が置き換えられると明記した文は、見つけていない [1]。
- **Windows の `args`**: `args` で直接起動する形では、`command` が実在の実行ファイル（`.exe` など）を指す必要がある [1]。
- **非同期のフックどうしの順番**: 文書に記述が無い（未確認）。非同期のフックは、実行ごとに別のバックグラウンドのプロセスになる [1]。
- 取得は、ページを読む道具が原文の短い文を添えて返す形で行った。[1] の末尾の約 5,000 字は読んでいない。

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
  - 補記（2026-12-20）: 手元の版は 2.1.353 で、上の 3 つとも版の条件を満たす。実機で動くことを確かめたのは `Interrupt` だけ。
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

## 3. 背景を透過した常駐ウィンドウ（表示の仕組み）

元アイデアの分岐点 1・2（表示の場所・表示の仕組み）と「常駐による負荷と邪魔さ」に答えるため、5 候補（Electron・Tauri v2・Godot 4.x・tkinter・PySide6）を、公式の文書だけで調べた。調査日は 2026-12-12。主張ごとに出典の番号を付け、出典の文は自分の言葉で要約した（短い引用だけ「」で示す）。ページを読む道具が小さなモデルの要約で返すため、設定名・条件の細部は、実装の前に原文で再確認することを勧める。長いページ（Tauri の設定リファレンス・Qt の名前空間のページなど）は範囲を分けて読んだが、全部は読み切れていない。読めなかった点は 3-4 に回した。

### 3-1. 一覧表

| 候補 | (a) 背景の透過 | (b) 最前面 | (c) クリックの透過 | (d) 常駐向けの設定 | (e) 3D | (f) 外部からの状態の受け取り | (g) ランタイム・ライセンス |
|---|---|---|---|---|---|---|---|
| Electron | `transparent: true` と `frame: false`。リサイズ不可、DevTools を開くと透過しない。Windows ではシステムメニュー・タイトルバーのダブルクリックで最大化できない [35] | `alwaysOnTop`、`setAlwaysOnTop`（`level` は macOS・Windows 向け）[36] | 透明な部分は通らない [35]。全体は `setIgnoreMouseEvents`（`forward` は macOS・Windows）[36][37]。部分は、要素にカーソルが入るたびに切り替える例が公式にある [37] | `skipTaskbar`・`setSkipTaskbar`（macOS・Windows）、`app-region: drag` [36][37] | Chromium を同梱 [42]。`webPreferences` の `webgl`（WebGL を有効にする。既定は true）[36] | main プロセスは Node.js の全 API が使える [40]。HTTP・WebSocket・ファイル監視の個別の API は未確認 | 開発に Node.js（LTS 推奨）が要る。利用者は不要 [39]。MIT [38] |
| Tauri v2 | `transparent`。Windows は `noRedirectionBitmap` で作成時の白いちらつきを避けられる [43]。`shadow` の注意あり [43] | `alwaysOnTop`・`setAlwaysOnTop` [43][44] | `setIgnoreCursorEvents`（カーソルのイベントの扱いを切り替える。範囲の記述なし）。部分の手段は未確認 [44] | `decorations`、`skipTaskbar`（Windows・Linux）、`data-tauri-drag-region` [43][44][46] | OS 側の webview を使う [51]。WebGL の記載は未確認 | `fs` プラグインの `watch`（Cargo の feature `watch` が要る）[50]。WebSocket プラグインはクライアント側 [49]。HTTP サーバーは未確認 | Rust・C++ Build Tools・WebView2。Node.js は JS のフロントエンドを使うときだけ [45]。MIT または MIT/Apache-2.0 [47] |
| Godot 4.x | `Window.transparent` ＋ `Viewport.transparent_bg` ＋ プロジェクト設定 `per_pixel_transparency/allowed`。Windows 対応。GPU ドライバ等に依存 [52] | `always_on_top`（Windows 対応）[52] | `mouse_passthrough`（全体）、`mouse_passthrough_polygon`（部分）。Windows は領域の外が描かれない [52] | `borderless`、`unfocusable`。タスクバー非表示のフラグは確かめられず [52] | 3D のシーンの取り込みは glTF 2.0 を推奨 [56]。VRM は公式の読んだページに記載なし [55][56] | `WebSocketPeer`（サーバーは `TCPServer` と組み合わせ）[53] | ゲームにエンジンのコピーが入る [7]。MIT [7]。要件は [57] |
| tkinter | `wm attributes -transparentcolor`（Windows）[58]。枠は `overrideredirect` [58] | `wm attributes -topmost`（全プラットフォーム）[58] | 公式の文書に記述なし（未確認）[58] | `overrideredirect`、`-toolwindow`（Windows）。ドラッグの手段は未確認 [58] | 3D の描画の手段は公式のページで確認できず（未確認）[59] | 標準ライブラリに `http.server`（本番向きでない警告あり）[62]。別スレッドからの Tk の呼び出しは失敗しうる [59] | Python 標準。Tcl/Tk は 8.5.12 以降、公式のバイナリは 9.0 を同梱 [59]。PSF License [60]、Tcl/Tk License [61] |
| PySide6 | `WA_TranslucentBackground`。Windows は `FramelessWindowHint` も要る [63] | `WindowStaysOnTopHint` [63] | `WindowTransparentForInput`（ウィンドウ全体）、`WA_TransparentForMouseEvents`（ウィジェット）[63]。部分の領域指定は未確認 | `FramelessWindowHint`、`Tool`、`WindowDoesNotAcceptFocus`（Windows ではタスクバーに出なくなる）[63] | Qt Quick 3D があるが GPL v3 または商用 [65][67]。PySide6 からの使用は未確認 | Qt WebSockets の `QWebSocketServer` [64]、`QFileSystemWatcher` [66]。PySide6 での提供は未確認 | Qt のモジュールは LGPL v3・GPL v3・商用 [67]。PySide6 自身のライセンスと必要な Python の版は未確認 [68] |

(h) 負荷・配布の大きさについて公式が述べていることは、候補ごとの詳細に書いた。

### 3-2. 候補ごとの詳細

#### Electron
- **(a) 透過**: `BrowserWindow` の `transparent` を `true` にする。公式の例は `frame: false` と `resizable: false` も指定する。制約は、透明な部分のクリックは通らない、リサイズできない、`resizable` を `true` にすると透過が壊れることがある、DevTools を開いている間は透過しない、の 4 点。Windows に固有の制約は、透過のウィンドウをシステムメニューやタイトルバーのダブルクリックで最大化できないこと [35]。
- **(b) 最前面**: `alwaysOnTop` と `setAlwaysOnTop(flag, level, relativeLevel)`。`level` は macOS・Windows 向けで、既定は `floating`。`floating` から `status` までは Windows でタスクバーより下、`pop-up-menu` 以上はその上に出る。Wayland は非対応 [36]。
- **(c) クリックの透過**: 透明な部分が自動で通ることはない [35]。ウィンドウ全体は `setIgnoreMouseEvents(ignore, { forward })`。`forward` は macOS・Windows 向けで、マウスの動きをページへ渡して `mouseleave` などを起こす [36][37]。Windows では、より高い整合性レベルのウィンドウ（管理者権限のものなど）が前面に来ると、転送が一時的に止まる（UIPI）[36]。公式の例は、カーソルが特定の要素に入ったときだけ受け取り、出たら通す、という切り替えをする [37]。キャラクターの形だけを受け取る領域の指定そのものは、公式の記述を確認できなかった。
- **(d) 常駐向け**: `skipTaskbar` / `setSkipTaskbar` は macOS・Windows [36]。枠なしウィンドウは CSS の `app-region: drag` で動かせる（`no-drag` で除外）。ドラッグ領域はポインタのイベントを無視するので、重なったボタンは反応しない [37]。`focusable` / `setFocusable` は macOS・Windows [36]。
- **(e) 3D**: Electron は Chromium と Node.js を同梱すると公式が述べる [42]。レンダラーは Web の標準に沿って動く [40]。`BrowserWindow` の `webPreferences` に `webgl`（WebGL を有効にする。既定は `true`）がある [36]。
- **(f) 状態の受け取り**: main プロセスは Node.js の API をすべて使える [40]。ファイル監視・HTTP・WebSocket の具体的な API の名前は、今回は確かめていない。
- **(g) ランタイム・ライセンス**: プロジェクトを作るには Node.js（npm 付き。LTS を推奨）が要る。利用者の PC に Node.js は要らない [39]。ライセンスは MIT [38]。
- **(h) 負荷・大きさ**: 公式の性能のページは、メモリ・CPU・ディスクの使用を減らす方法を述べるが、Electron 自体の基準値や配布物の大きさの数値は述べない [41]。

#### Tauri（v2）
- **(a) 透過**: ウィンドウ設定の `transparent`。Windows では、`noRedirectionBitmap` が透過のウィンドウを作るときの白いちらつきを避けるのに役立つ、と書かれている。`shadow` は、Windows で装飾のあるウィンドウでは `false` でも効かず影が常に付く。枠なしウィンドウで `true` にすると 1px の白い枠が付き、Windows 11 では角が丸くなる [43]。`macOSPrivateApi` は、透過の API を有効にする設定だったが、Tauri 2.12.1 以降は常に有効で何もしない [43]。
- **(b) 最前面**: ウィンドウ設定の `alwaysOnTop` と、JS の `setAlwaysOnTop`（権限 `core:window:allow-set-always-on-top` が要り、`core:window:default` には含まれない）。プラットフォーム別の注意の記載はない [43][44]。
- **(c) クリックの透過**: JS の `setIgnoreCursorEvents(ignore)`（権限 `core:window:allow-set-ignore-cursor-events`）。プラットフォーム別の注意の記載はない。全体か部分かの範囲は書かれておらず、部分の領域を指定する仕組みは、読んだ範囲では確認できなかった [44]。ウィンドウのカスタマイズのページはクリックの透過に触れない [46]。
- **(d) 常駐向け**: `decorations: false` で枠を消す。`skipTaskbar` は Windows・Linux でタスクバーのアイコンを隠す（JS の `setSkipTaskbar` は macOS で非対応）[43][44]。`data-tauri-drag-region` 属性で要素をドラッグの領域にでき、子の要素には継承されない。権限 `core:window:allow-start-dragging` が要る。公式は、タッチ・ペンの入力のためにこの属性の要素へ CSS の `app-region: drag` を付けることも示す [46]。`focusable` の設定もある [43]。
- **(e) 3D**: Tauri は OS の webview を使う [51]。WebGL を使えるという記載は、読んだページに無かった（未確認）。
- **(f) 状態の受け取り**: `fs` プラグインの `watch`（待ってまとめる）と `watchImmediate`（すぐ通知）で、ファイル・フォルダの変更を監視できる。Cargo の feature `watch` が要る [50]。WebSocket プラグインはクライアントとして外へつなぐもので、自分でサーバーにはならない [49]。ローカルホストの HTTP サーバーを立てる公式の手段は、今回は確かめていない。
- **(g) ランタイム・ライセンス**: Windows では、Microsoft C++ Build Tools、WebView2（Windows 10 1803 以降と新しい版は同梱済み）、Rust（MSVC のツールチェイン）が要る。Node.js は JavaScript のフロントエンドを使うときだけ。MSI を作るときは VBSCRIPT の機能も要る [45]。リポジトリは「MIT、または場合により MIT/Apache 2.0」と書く。ロゴだけは CC-BY-NC-ND [47]。
- **(h) 負荷・大きさ**: 公式は、Tauri は既定で非常に小さなバイナリを作ると述べ、`lto`・`opt-level`・`strip` などでさらに縮める方法を載せる。実行時のメモリの記述は無い [48]。OS の webview を使うので小さい、とも述べる [51]。

#### Godot（4.x）
- **(a) 透過**: `Window` の `transparent`（既定 `false`）は、背景を透明にできるようにする。Linux・macOS・Windows 向けだが、GPU のドライバ・ディスプレイ・コンポジターに依存する。プロジェクト設定の `display/window/per_pixel_transparency/allowed` が `false` だと効かず、`Viewport.transparent_bg` が `false` でも効かない [52]。`display/window/size/transparent` などの設定の既定値は `false` [54]。レンダラー別の制限の記述は、確かめられなかった。
- **(b) 最前面**: `always_on_top`（Linux の X11・macOS・Windows・埋め込みウィンドウ）。`transient` が有効だと効かない。全画面のウィンドウでは無視される [52]。
- **(c) クリックの透過**: `mouse_passthrough`（真にするとマウスのイベントが下のウィンドウへ通る。ネイティブのウィンドウだけで有効で、埋め込みウィンドウには効かない。Windows 対応）。`mouse_passthrough_polygon` は、マウスを受ける多角形の領域を指定し、外は通る。**Windows では、領域の外が描かれない**（Linux X11・macOS では描かれる）[52]。
- **(d) 常駐向け**: `borderless`（Windows 対応。全画面では無視）、`unfocusable`（フォーカスを受けない。マウスのクリック以外の入力を無視する。Windows 対応）[52]。`popup_window` はウィンドウの一覧に別ウィンドウとして出ない、と書かれているが、タスクバーから隠すための設定としての記述は確認できなかった。`popup_wm_hint` は Linux の Wayland だけ [52]。
- **(e) 3D**: Godot は 3D シーンの取り込みを持つ。対応の形式は glTF 2.0（`.gltf`・`.glb`、推奨）、`.blend`（ローカルの Blender で glTF に変換）、DAE、OBJ、FBX（4.3 以降は ufbx）[56]。VRM は、読んだ取り込みの 2 つのページのどちらにも出てこない [55][56]。つまり、VRM を公式の機能として読み込める、という記述は確認できなかった（公式以外のアドオンの有無は調べていない）。
- **(f) 状態の受け取り**: `WebSocketPeer` がクライアントとサーバーの両方の例に使われる。専用の WebSocket のサーバーのクラスは無く、サーバーは `TCPServer` で待ち受けて `accept_stream()` に渡す。HTTP のサーバーのクラスは、そのページに記載がない [53]。
- **(g) ランタイム・ライセンス**: エンジン自体が MIT [7]。書き出したプロジェクトの要件（Windows 10 以降。最小は Compatibility なら OpenGL 3.3 か Direct3D 11、RAM 2GB、ストレージ 150MB 程度、いずれも簡単なプロジェクトの基準）[57]。
- **(h) 負荷・大きさ**: 公式は上の要件を、簡単なプロジェクトの基準として示し、低性能の機器で試すよう勧める。常駐時の負荷の数値は述べない [57]。

#### tkinter
- **(a) 透過**: `wm attributes` の `-transparentcolor`（Windows 向け）が、透明にする色を指定する。空文字（既定）は透明色なし [58]。`-alpha`（全プラットフォーム）はウィンドウ全体の半透明で、0.0 が完全に透明 [58]。枠は `wm overrideredirect` で消せる（ウィンドウマネージャーが無視する。変更は、最初に表示するとき、または非表示から戻すときにだけ確実に効く）[58]。
- **(b) 最前面**: `wm attributes -topmost`（全プラットフォーム）[58]。
- **(c) クリックの透過**: 読んだ範囲の公式の文書（Tcl/Tk の `wm`）に記述は無い（未確認）[58]。
- **(d) 常駐向け**: `-toolwindow`（Windows。MSDN の定義の toolwindow 形式）[58]。タスクバーに出さない・枠なしで動かす、などの手段は、公式の文書から確かめられなかった（未確認）。
- **(e) 3D**: 読んだ `tkinter` のページに、3D の描画の記述は無かった（`Canvas` に少し触れるだけで、ページは全部は読めていない）（未確認）[59]。
- **(f) 状態の受け取り**: 標準ライブラリの `http.server`（`HTTPServer`・`ThreadingHTTPServer`）で HTTP のサーバーを立てられる。ただし公式は「本番向きではない。基本的な安全の確認しかない」と警告する [62]。Tk は単一スレッドで、イベントのループを回しているスレッド以外からの `tkinter` の呼び出しは失敗しうるので、長い処理は `after` のタイマーで分けるか別スレッドで行う、と述べる [59]。
- **(g) ランタイム・ライセンス**: Python 標準のモジュール。Tcl/Tk は 8.5.12 以降が必要で、公式のバイナリは Tcl/Tk 9.0 を同梱する [59]。Python は PSF License v2 [60]。Tcl/Tk は、どんな目的でも使え、配布・改変でき、著作権表示を残す条件の「Tcl/Tk License Terms」[61]。
- **(h) 負荷・大きさ**: 公式の記述は確認できなかった。

#### Qt for Python（PySide6）
- **(a) 透過**: `Qt::WA_TranslucentBackground` が、ウィジェットにアルファチャンネルを与えて透明な部分を見せる。**Windows では `Qt::FramelessWindowHint` のウィンドウフラグも要る**。表示した後での切り替えは、すべての環境では対応していない [63]。
- **(b) 最前面**: `Qt::WindowStaysOnTopHint`。一部の X11 のウィンドウマネージャーでは、`X11BypassWindowManagerHint` も要る [63]。
- **(c) クリックの透過**: `Qt::WindowTransparentForInput` はウィンドウを出力専用にし、入力が通る。`Qt::WA_TransparentForMouseEvents` はウィジェットとその子の上でマウスのイベントが下へ通る（既定は無効）[63]。形に合わせた部分の領域の指定は、読んだページに無かった。
- **(d) 常駐向け**: `Qt::FramelessWindowHint`（枠なし）、`Qt::Tool`（小さなツールウィンドウ）、`Qt::WindowDoesNotAcceptFocus`（フォーカスを受けない。**Windows ではタスクバーに出なくなる**）、`Qt::WA_ShowWithoutActivating`（アクティブにせず表示）[63]。枠なしでドラッグして動かす公式の手段は、確かめていない。
- **(e) 3D**: Qt Quick 3D は、Qt Quick の上の 3D の API（glTF の資料のガイドあり）。商用ライセンス、または GPL v3 で提供される。読んだページは PySide6 に触れない（C++・QML の説明）[65]。ほかの Qt のモジュールは LGPL v3 だが、Qt Quick 3D など一部は GPL v3 だと公式が述べる [67]。
- **(f) 状態の受け取り**: `QWebSocketServer`（Qt WebSockets モジュール）は WebSocket のサーバーを実装する [64]。`QFileSystemWatcher` はファイル・フォルダの変更を通知し、同時に監視できる数に OS 依存の上限がありうる [66]。どちらも PySide6 から使えるかは、公式のページで確かめていない。
- **(g) ランタイム・ライセンス**: 公式のソースの README は、Qt 6.11 以降では Python 3.10 以降に対応すると書く（これはソースからビルドする文脈の記述）[68]。Qt のモジュールは、商用、LGPL v3、または GPL v3 のいずれか [67]。LGPL の配布の義務は、読んだページに書かれていない [67]。PySide6 パッケージ自身のライセンスは確かめられなかった。
- **(h) 負荷・大きさ**: 公式の記述は確認できなかった。

### 3-3. このプロジェクトの方針と照らした要点

方針: 段階 3（3D・VRM）へ移しやすい、手元で完結する、公開できる。事実の整理にとどめ、選ぶ推奨はしない。

- **透過・最前面・枠なしを、公式の設定で 5 候補ともできる**: ただし条件が違う。Qt は Windows で枠なしの指定が必須 [63]、Electron は透過のウィンドウでリサイズ不可・DevTools 中は透過しない [35]、Tauri は Windows で影・白い枠・白いちらつきの注意 [43]、Godot は 3 つの設定の組み合わせが要る [52]、tkinter は色を 1 色指定する方式（Windows）[58]。
- **クリックの透過（作業の邪魔にならないために重要）**: 全体を通す手段は、Electron [36]・Godot [52]・PySide6 [63] にある。Tauri はカーソルのイベントを切り替える `setIgnoreCursorEvents` があるが、範囲の記述は無い [44]。**部分的に（キャラクターの上だけ受け、ほかは通す）**は、Godot が多角形で公式に持つ（Windows は領域外が描かれない）[52]。Electron は透明な部分が自動で通らず、要素ごとの切り替えの例がある [35][37]。Tauri・PySide6・tkinter は、部分の手段を確かめられなかった。
- **3D（VRM）への移りやすさ**: Electron・Tauri は Web の描画（webview）で、元アイデアの案 A（three.js と three-vrm、調査②で MIT [17][19]）と同じ基盤にできる見込みがある。Electron は WebGL の設定（既定で有効）が公式にある [36]。Tauri の webview での WebGL の記載は、今回の公式のページで確かめていない。Godot は 3D のエンジンで、glTF は公式に取り込めるが、VRM は公式の読んだページに記載がない [56]。PySide6 は Qt Quick 3D があるが、GPL v3 または商用で、PySide6 からの使用は未確認 [65][67]。tkinter は 3D の手段を確認できなかった [59]。
- **手元で完結するか**: 状態の受け取りは、Godot（WebSocket）[53]・PySide6 の Qt WebSockets [64]・tkinter の `http.server`（警告あり）[62]・Tauri の `fs` 監視 [50] がそれぞれ標準または公式にある。いずれも、受け付ける宛先をローカルに限る設計は設計者の責任になる（ファイルの受け渡しなら、ネットワークの待ち受けは要らない）。
- **導入するもの・公開の条件**: Electron は開発に Node.js が要る [39]。Tauri は Rust と C++ Build Tools [45]。Godot は実行ファイルにエンジンが入り、MIT の表示を残す [7]。tkinter は Python 標準 [59]。PySide6 は Qt のライセンス（LGPL v3 の義務、一部モジュールは GPL v3）の確認が要る [67]。Electron・Tauri・Godot は MIT 系 [7][38][47]。
- **常駐の負荷**: 公式が数値で述べているものは見つからなかった。Tauri は「小さなバイナリ」[48]、Godot は簡単なプロジェクトの要件 [57]、Electron は軽くする方法のページ [41] を載せるのみ。手元での計測が必要。

### 3-4. 確かめられなかったこと（未確認）

- Tauri の webview での WebGL の可否（公式のページに明記が見つからなかった。Electron は点検のときに `webgl` の設定を確認した [36]）。Tauri が Windows で使う WebView2 の仕様は、Tauri の概念のページに名前が出なかった [51]（前提条件のページには出る [45]）。
- Electron の `transparent` の窓レベルのオプションの詳細（API のページの後半を読んでいない）。透明な部分だけを通す手段（Electron の公式の記述は、通らないとする [35]）。HTTP・WebSocket・ファイル監視の API の名前。
- Tauri の `setIgnoreCursorEvents` の部分指定、`transparent` の Windows での詳細な制約（設定のページの前半を読んでいない）、webview の WebGL、ローカルの HTTP サーバーの公式の手段。
- Godot のレンダラー別（Compatibility など）の透過の制限（プロジェクト設定のページは巨大で、説明の部分に届かなかった [54]）。タスクバーに出さない設定の有無。VRM の公式以外のアドオンの存在・条件。ファイル監視の公式の手段。
- tkinter のクリックの透過、枠なしウィンドウのドラッグ、3D、`-transparentcolor` を使ったときの縁の見え方。
- PySide6 自身のライセンス、必要な Python の版（README の記述はソースのビルドの文脈）、Qt Quick 3D・Qt WebSockets・QFileSystemWatcher の PySide6 での提供、`setMask` など形に合わせた入力の領域の指定、LGPL の配布の義務の中身。
- 5 候補の常駐時の CPU・メモリの実測値（公式の記述なし。実機の計測が要る）。
- 候補ごとの配布物の大きさの実測値（公式の数値は Godot の要件と、Tauri の「小さい」の表現のみ）。

## 4. 似た既存の OSS（Claude Code の状態に合わせて動くキャラクター）

元アイデアの「類似の既存 OSS・ツール」に答えるため、Claude Code のフックで状態を受け取り、キャラクターの見た目を変える OSS を探し、表示の場所と基盤が違う 6 件を選んで、それぞれの公式のリポジトリ（README・LICENSE・フックのスクリプト・状態を書く／受け取るソース）を読んだ。調査日は 2026-12-12。目的は、分岐点 1・2 の参考と、コード・絵を流用できるかの判断の材料にすること。各リポジトリの主張は、そのリポジトリ自身を出典とする（出典はリポジトリごとに 1 つの番号にまとめ、読んだファイルの名前を本文に書いた）。ページを読む道具が要約で返すため、細部は流用の前に原文で再確認することを勧める。ソースは一部のファイルだけを読んだので、「無い」と書いたものは「読んだファイルには無い」の意味である。

この節は、調査日の時点で読んだ範囲の事実の記録で、各 OSS の優劣や安全性を評価するものではない。その後に変わっていることがある。

検索では、ほかにも同じ種類の OSS が 10 件ほど見つかった（Claude Code 向けのデスクトップのペットが特に多い）。読んでいないので、この節の主張には含めない。

### 4-1. 一覧表

| リポジトリ | 表示の場所・OS | 基盤 | 透過・最前面・クリックの透過 | 状態の受け取り | フックの入力の扱い・外への通信 | コードのライセンス | キャラクターの絵 |
|---|---|---|---|---|---|---|---|
| claude-code-mascot-statusline [69] | ターミナルのステータスライン。OS の記載なし | TypeScript（Node.js）。半角のブロック文字で描く | 該当しない | 11 のイベント。セッションごとの JSON ファイル（一時ファイルに書いてから置き換え） | 書くのはイベント名・ツール名・回数などで、プロンプト・`tool_input` は保存しない。ただし、使用量の表示のために、Claude の認証情報（macOS はキーチェーン、ほかは設定フォルダの `.credentials.json`）のトークンで Anthropic の使用量の API を呼ぶ処理がある | MIT | ドット絵の猫。作者・出どころ・絵のライセンスの記載なし |
| Claude-pet（DecoudJuan）[70] | デスクトップのウィンドウ。Windows・macOS・Linux | Electron、素の JavaScript、コードで描く SVG | 透過・最前面（右クリックで切り替え）・描いた部分以外のクリックの透過・ドラッグ、いずれもあり | 6 のイベント（`PreToolUse` はあえて入れない）。セッションごとの JSON ファイルを 600 ミリ秒ごとに見る。複数のセッションは「判断待ち＞作業中＞待機」の順で表示 | 保存するのは作業フォルダ・トランスクリプトのパス・ツール名・通知の文（160 字まで）など。プロンプト・`tool_input` は読まない。外への通信は、更新の確認として多くても 24 時間に 1 回 GitHub の API（環境変数などで止められる） | MIT | 自作の SVG（作者の記載なし）。アバターを差し替える仕組み（フォルダに描画のスクリプトと登録のスクリプトを置く）があり、文書 `AVATARS.md` で決まりを定めている |
| claude-pet（wkai2573）[71] | デスクトップのウィンドウ。Windows 10/11 | Python・tkinter・Pillow（絵はコードで描く） | `-transparentcolor` で透過、ドラッグできる。最前面・クリックの透過の記載なし | 7 のイベント。1 つの JSON ファイル（複数のセッションは区別せず、後のイベントで上書き）。ほかに、二重起動の防止用にローカルの TCP のポート | フックはイベント名とツール名だけを使い、保存は状態と時刻だけ。チャット・使用量の確認の機能は、手元の `claude` コマンドを起動する。外への通信は、更新の確認として 1 日 1 回 GitHub | MIT | README に、コミュニティで人気のキャラクターのファンアートと書かれている。絵のライセンスの記載なし |
| claude-pet（nervouna）[72] | デスクトップのウィンドウ。macOS 13 以降（Linux は未確認、Windows の記載なし） | Electron・three.js。3D のモデルは、ファイルを読まず、コードで角の丸い箱を組み立てる | 透過・最前面・キャラクター以外のクリックの透過・ドラッグ（自前の処理）、いずれもあり | 12 のイベント。`curl` で 127.0.0.1 の HTTP（既定のポート 46821）に送る。複数のセッションは「判断待ち＞作業中＞考え中」の順で表示 | フックは入力の JSON を**丸ごと**ローカルのサーバーに送る（README は、プロンプトやツールの入力が含まれると明記）。アプリはメモリに一部だけ持ち、保存しないと README にある（該当のソースは読んでいない）。待ち受けは 127.0.0.1 だけ | MIT | Claude Code のマスコットの 3D 版と明記。README で、非公式であり、マスコットのデザインは Anthropic のもので MIT の対象外と断っている |
| claude-pet（xtrimsystems）[73] | デスクトップの上に重ねる層（画面の中を歩く・登る）。Linux の Wayland（`wlr-layer-shell` の対応が要る） | Python・GTK 4・Cairo。Shimeji 系の PNG の連番 | 透過・最前面・絵の範囲以外のクリックの透過、いずれもあり | `/tmp` の 1 つのファイルを 300 ミリ秒ごとに見る。セッションごとの印のファイルで、最後のセッションが終わるとペットも終わる | フックが読むのは `session_id` だけ。外への通信は読んだファイルに無い | MIT | 作者の記載なし。謝辞に Shimeji 系の既存の素材集の名前、追加の素材に他社の映画の登場人物があり、ライセンスの記載なし |
| V1R4 [74] | デスクトップのウィンドウ。macOS・Windows（フックは WSL）・Linux。GPU（Apple Silicon か NVIDIA）が要る | Tauri 2・TypeScript・three.js・`@pixiv/three-vrm`（VRM のモデルを読む）。声は手元の Python のサーバー（FastAPI）で Kokoro を動かす。口の動きは音量に合わせる | 最前面・枠なしは設定にある。設定は `transparent: false` で、README の「透明なオーバーレイ」と食い違う。クリックの透過・ドラッグは読んだファイルに無い | 6 のイベント。127.0.0.1:5111 の HTTP に送り、アバターは WebSocket で受け取る | 話す文を作るため、フックがトランスクリプトを読み、Claude の返答の中の `<tts>` という印の部分を取り出す（Claude に印を書かせる前提）。ログに、話す文の先頭 80 字を書く。初回に音声のモデル（約 350MB）を取得する。待ち受けは 127.0.0.1 だけ | MIT | 既定の VRM のモデルを同梱しているが、作者・ライセンスの記載なし。Kokoro のモデル・声のライセンスもリポジトリに記載なし |

### 4-2. 流用できるか（このプロジェクトの方針と照らして）

方針: デザインはオリジナルで Anthropic・Claude の公式のキャラクターに似せない、素材は自作か再配布が明確に許されたものだけ、フックからは状態だけを受け取り中身を記録・送信しない（`CLAUDE.md`）。事実の整理にとどめ、選ぶ推奨はしない。

- **コード**: 6 件とも MIT [69]〜[74]（[69] はリポジトリのページの表示による。LICENSE のファイルは開いていない）。著作権の表示とライセンスの文を残せば、コードの一部を使ったり土台にしたりできる。ただし、依存するパッケージのライセンスは今回確かめていない。
- **キャラクターの絵**: 流用できるものは見つからなかった。絵に別のライセンスを書いたものは 6 件とも無い。2 件は公式のマスコット、またはコミュニティのキャラクターを描いたもの [71][72]、1 件は既存の素材集や他社の登場人物とのつながりがある [73]、1 件は同梱のモデルの出どころが書かれていない [74]。[69][70] は絵のライセンスを別に書いていない（[70] はコードで描くため MIT の範囲とも読めるが、確かめていない）。いずれにしても、他者のデザインを使うことは「オリジナルにする」方針と合わない。
- **フックの作り（中身を扱わない設計の参考）**: 方針に近いのは、状態の語とセッションの印だけを書く [73]、イベント名とツール名から状態を決め、状態と時刻だけを保存する [71]、状態の項目だけを保存する [69] のフックの部分。一方、入力を丸ごとローカルに送る [72]、トランスクリプトを読み返答の一部をログに書く [74]、通知の文と作業フォルダを保存する [70] は、そのまま写すと「状態だけ」の既定から外れる。[69] の使用量の取得（認証情報を読んで外部の API を呼ぶ）も、手元で完結する方針から外れる。
- **設計の参考になる工夫**: 複数のセッションの優先の順位（判断待ちを最優先）[70][72]、セッションごとのファイルと、一時ファイルに書いてから置き換える書き方 [69][70]、セッションが終わった・プロセスが消えたファイルの片付け [70][73]、アバターを差し替える仕組みと決まりの文書 [70]、描いた部分以外のクリックを通す処理 [70][72]、`PreToolUse` をあえて使わない判断 [70]。

### 4-3. 分岐点 1・2 から見た傾向

- **表示の場所**: 6 件のうち 5 件がデスクトップのウィンドウ、1 件がステータスライン [69]。ブラウザのページで表示するものは、今回読んだ中には無かった。
- **基盤**: Electron 2 件 [70][72]、Tauri 1 件 [74]、Python の GUI 2 件（tkinter [71]・GTK [73]）、ターミナル 1 件 [69]。3D は 2 件で、どちらも three.js（コードで組み立てる [72]、VRM を読む [74]）。調査③の 3-3 で述べた、Electron・Tauri なら three.js と three-vrm と同じ基盤にできるという見込みの実例になっている。
- **状態の受け渡し**: ファイル 4 件 [69][70][71][73]、ローカルの HTTP 2 件 [72][74]。状態の受け渡しに外部のサーバーを使うものは無い。ほかの外への通信として、[69] の使用量の取得、[70][71] の更新の確認、[74] の初回のモデルの取得がある。
- **声**: 声を出すのは 1 件だけで [74]、手元で音声合成を動かし、話す文は Claude の返答から取る。元アイデアの分岐点 5 の「判断待ちの内容の読み上げ」に近い例だが、中身を扱う。

### 4-4. 確かめられなかったこと（未確認）

- 各リポジトリの最新のコミットの日付（読んだページに表示が無かった）。どれも作られて間もないとみられ、続けて保守されるかは分からない。
- [69] の使用量の取得を、どの処理が呼ぶか（表示の処理とみられるが、読んでいない）。[70] がトランスクリプトの伸びを見る処理（`turn.js`）が、大きさだけを見るのか中身を読むのか。[70] の更新の確認のほかに外への通信が無いか（`main.js`・`update.js` を読んでいない）。[72] のアプリがペイロードを保存しないこと（`sessions.js` を読んでいない）。[73] のフックの導入のスクリプト。[74] の音声合成の処理（`tts_engine.py` など）に外への通信が無いか、クリックの透過・ドラッグの処理（Rust 側）。
- 6 件の依存するパッケージのライセンス。
- [74] が同梱する VRM のモデルと、Kokoro のモデル・声のライセンス（リポジトリに記載なし。使うなら提供元で確かめる）。

## 5. 構成案のための補足（Electron と Tauri の比較・音声とのつなぎ方）

話し合いで、分岐点 2 を全体の構成案を見て決めることになり、構成案に効く 4 点を、公式の文書（提供元のドメインと公式のリポジトリ）で調べた。調査日は 2026-12-12。ページを読む道具には、主張ごとに原文の短い文を返させ、それと照らして書いた。原文の文は自分の言葉で要約した。

### 5-1. Tauri の webview の 3D と、クリックの部分の透過

- **webview**: Tauri は Windows で WebView2 を使い、WebView2 は Microsoft Edge、つまり Chromium を元にしている [75]。ただし、このページに WebGL・GPU の記載は無い [75]。Chromium を元にしているので three.js が動く見込みは高いが、Tauri の公式の文書で WebGL を明記した記述は、今回も確かめられなかった。実例として、調査④の [74] が Tauri で three.js と three-vrm を使っている（動くことを公式が保証したものではない）。
- **クリックの透過**: `setIgnoreCursorEvents(ignore)` の説明は「カーソルのイベントの振る舞いを変える」で、引数は真偽値だけ。全体か一部か、プラットフォームごとの違いの記述は無い [44]。ウィンドウの一部の範囲・形を指定してクリックを通す API は、window の JavaScript API のページ（読めたのは全体の約 3 分の 2 まで）には無かった [44]。つまり、キャラクターの上だけクリックを受けるには、Electron の公式の例 [37] と同じく、カーソルの位置に合わせて真偽値を切り替える処理を自分で書くことになる見込み（その処理を Tauri で書いた公式の例は確かめていない）。
- **右クリックのメニュー**: メニューの API の `Menu.popup()` が、指定したウィンドウにコンテキストメニューとして出す。位置を省くと、マウスの今の位置に出る。この API が使うコマンドは、既定で有効の権限の組 `core:menu:default` に含まれ、追加の設定は要らない [76]。

### 5-2. Electron のファイルの監視と右クリックのメニュー

- **main プロセス**: main プロセスは Node.js の環境で動き、Node.js の API をすべて使える [79]。
- **ファイルの監視**: Node.js の `fs.watch` は、プラットフォームの間で完全には一貫せず、使えない場面がある、と公式が注意している。Windows では `ReadDirectoryChangesW` に依り、監視しているフォルダを移動・名前の変更すると通知が来ない [78]。`fs.watchFile` は stat による定期の確認（既定の間隔は 5007 ミリ秒）で、遅く信頼性も劣るので、できれば `fs.watch` を使うよう勧めている [78]。調査④の [70] は、どちらも使わず 600 ミリ秒ごとにファイルを読んでいる。監視の通知を使うか、一定の間隔で読むかは、設計で決める（同じことは Tauri の `fs` の監視 [50] にも当てはまる）。（2026-12-13 に、一定の間隔で読むと決めた。構成案の 6）
- **右クリックのメニュー**: `Menu` は main プロセスの部品で、`menu.popup()` がウィンドウにコンテキストメニューを出す [77]。

### 5-3. three.js と three-vrm を npm 無しで使えるか

- three-vrm の README は、使い方を「HTML から」と「npm で」の 2 つに分けている。「HTML から」は、CDN（jsDelivr）から import map で three.js（例は 0.186.0）・three.js の追加の部品（`GLTFLoader`）・three-vrm を読み込む例を示す [18]。npm の道は `npm install three @pixiv/three-vrm` [18]。
- CDN から読む形は、アプリを起動するたびに外部と通信するので、手元で完結する方針には合わない。同じファイルを手元に置いて読む形が考えられるが、three.js・three-vrm の公式の文書でそのやり方を確かめていない（最初に試した導入のページの URL は 404 だった。正しい URL で読んだ結果は 5-5）。ファイルを手元に置くなら、MIT の表示を残す（調査② [17][19]）。
- つまり、npm 無しでも作れる見込みはあるが、公式の手順として確かめたのは CDN の形だけである。Electron は開発に Node.js が要るので [39]、この点は Electron では差にならず、Tauri で Node.js を避けられるかどうかにだけ関わる。

### 5-4. 音声合成と基盤のつなぎ方（段階 4）

- **VOICEVOX**: エンジンの実体は HTTP のサーバーで、要求を送れば音声を合成できる [80]。README の例と文書の URL は `127.0.0.1:50021` を使う（既定の値としての明記は無い。待ち受けるホストは `--host` か環境変数 `VV_HOST` で指定できる）[80]。合成は、`/audio_query` に文を送って得た結果を `/synthesis` に送り、WAV を受け取る 2 段の流れ [80]。安全のため、`localhost`・`127.0.0.1`・`app://`・ブラウザの拡張・Origin 無し以外の Origin からの要求は受け付けない（`--cors_policy_mode`・`--allow_origin` で変えられる）[80]。エンジンのライセンスは、LGPL v3 と、ソースの公開が要らない別のライセンスの二重 [80]。
- **Piper**: 使い方は、コマンドライン・Python の API・Web のサーバー・C/C++ の API の 4 つ [23]。Web のサーバーはポート 5000 で動き（`--host`・`--port` で変えられる）、`/synthesize` に JSON で文を送る [81]。待ち受けるホストの既定値は書かれていない [81]。対応する言語の一覧に日本語（`ja_JP`）がある。声のモデルの名前は、このページには無い [82]。
- **基盤との関係**: どちらも手元の HTTP のサーバーとして呼べるので、Electron の main プロセス（Node.js）[79] からも、Tauri の Rust 側からも呼べる見込みで、基盤を選ぶ制約にはならない。ただし、VOICEVOX を画面の側（webview）から直接呼ぶと、Origin の制限に当たりうる。Tauri の画面の Origin が何になるかは確かめていない。Origin の無い要求は受け付ける [80] ので、main プロセス・Rust 側から呼ぶ形にすれば、この制限を避けられる。
- **待ち受けの範囲**: VOICEVOX・Piper の Web のサーバーは、どちらも待ち受けるホストを指定できる [80][81]。手元に限るなら `127.0.0.1` を明示する（既定値は、どちらの文書でも確かめていない）。

### 5-5. 追加の調べ（未確認の点を詰める）

作者の方針（確かめきれていないことは判断の基準にしない）を受けて、5-1 と 5-3 の未確認の点を追加で調べた。調査日は 2026-12-12。公式の文書に加え、Tauri の公式のリポジトリの issue（要望・不具合の報告）を読んだ。issue の中の発言は、Tauri のメンバーの印（Member）が付いたものだけを Tauri 側の見解として扱う。

- **WebView2 の描画**: Microsoft の WebView2 の紹介のページは、WebView2 が Microsoft Edge を描画のエンジンとして使い、最新の Chromium に頼れる、と述べる [87]。WebGL・GPU の記述は、このページにも無い [87]。Tauri の公式の文書・Microsoft の WebView2 の紹介のページのどちらにも、WebGL の明記は見つからなかった。
- **Tauri のクリックの部分の透過**:
  - 透明な部分だけクリックを通す機能の要望 [84] に、Tauri のメンバーが「これは実装しない」と答え、代わりに、必要に応じて無視のモードを切り替えるやり方を示した。この要望は、重複として閉じられた [84]。
  - `setIgnoreCursorEvents` に、Electron の `forward`（無視している間もマウスの動きをページに渡す）に当たる仕組みを足す要望 [85] は、開いたまま。Tauri のメンバーは、作れるとは約束できない、と書いている [85]。つまり Tauri では、無視している間はページがマウスの動きを受け取れず、カーソルの位置を別の方法で調べて切り替える必要がある（[85] の要望の理由）。
  - Windows 10 で、透過・最前面のウィンドウの `set_ignore_cursor_events` を切り替えるときに、透明な部分が黒くなるという不具合の報告がある [86]。開いたままで、原因は報告者の仮説、Tauri のメンバーの確認は無い [86]。
  - 比べるときの注意: Electron の側の不具合の報告（issue）は調べていない。Tauri の issue だけを数えると、Tauri に不利に偏る。
- **three.js の導入**: 公式の導入のページは、「npm とビルドの道具で入れる」と「CDN から読み込む」の 2 つを示し、多くの人には npm の方を勧める [83]。CDN の例は jsDelivr の URL だけで、ファイルを手元に置く形は書かれていない [83]。また、作る機能の一部はファイルを直接開いた形では安全上の理由で動かないので、手元のサーバーで配る必要がある、と述べる [83]。つまり、公式が勧める道（npm）では、Electron でも Tauri でも Node.js が要る。

### 5-6. 確かめられなかったこと（未確認）

- WebView2・Tauri での WebGL の公式の明記（5-5 のとおり、どちらの公式の文書にも無い）。Tauri の画面の Origin。window の API のページの残りの約 3 分の 1。
- three.js・three-vrm のファイルを手元に置いて npm 無しで読む公式の手順（公式の導入のページには無い [83]）。Electron・Tauri のアプリの中では、ファイルを直接開く形と手元のサーバーのどちらに当たるか。
- Electron の側の、透過・最前面のウィンドウやクリックの透過の不具合の報告。
- VOICEVOX・Piper の待ち受けるホストの既定値。Piper の日本語の声のモデルの名前と、その声のライセンス（調査②の MODEL_CARD のたどり方 [24] で確かめる）。VOICEVOX のキャラクターごとの規約（調査②）。

### 5-7. 試作の始め方とテストの道具（2026-12-13 に追加）

- **Electron の始め方**: 公式の最初のチュートリアルは、`npm init`（入口は `main.js`。作者と説明は何でもよいが、後のパッケージングで要る）のあと、`npm install electron --save-dev` で Electron を開発用の依存として入れる。起動は `package.json` の `"start": "electron ."` で、`npm run start` で動かす。最初の `main.js` は1行の `console.log` で、端末に文が出ることを確かめる。Windows では WSL を使わないよう注意がある [90]。
- **Electron Forge**: パッケージングと配布のための道具。Electron 本体に配るための道具が入っていないので、公式のチュートリアルはパッケージングの章で、できているプロジェクトに後から足す [91]。
- **`node:test`**: Node.js に入っているテストの道具で、Node.js 20 から安定版。npm での導入は要らず、`node --test` で動かす。カバレッジなど一部の機能は実験的 [92]。
- **Node.js の版**: 2026-12-13 の時点で、24 系の最新は v24.24.0 で、版の一覧に LTS と表示されている（ダウンロードのページの版の一覧）。Windows では、PC 全体に入れるときは `.msi` のインストーラを使うよう書かれている [93]。
- **版の確かめ方**: Electron の Prerequisites は、Node.js の LTS の最新版を勧め、`node -v`・`npm -v` で入っている版が表示されると書いている [39]。
- **インストーラが本物かの確かめ方**: 公式の README の「Verifying binaries」は、各版のダウンロードのフォルダにある `SHASUMS256.txt.asc`（ファイルごとの SHA の値と、リリースの担当者の署名）を使い、`gpgv` で署名を確かめてから `shasum --check` で照らす手順を示す。Windows 用のコマンドは書かれていない [94]。v24.24.0 のフォルダには `SHASUMS256.txt` と、Windows の x64 用の `node-v24.24.0-x64.msi` がある [95]。PowerShell の `Get-FileHash` は、既定で SHA256 を使う [96]。

### 5-8. Node.js 26 と、インストーラの追加ツール（2026-12-13 に追加）

ダウンロードのページは最新の LTS を既定で示す [93]。Node.js の Windows のインストーラには、ネイティブモジュール用の追加ツールを入れる選択肢がある。開発に使う版を 26 に変えたことと、その選択肢を選んだときに入るものについて調べたこと。

- **Node.js の版の状態**: 2026-12-13 の時点で、26 は Active LTS（保守の終わりは 2029-04-30）、24 は Maintenance LTS（同 2028-04-30）[98]。ダウンロードのページは、最新の LTS として v26.15.0 を示す [93]。v26.15.0 のフォルダには `SHASUMS256.txt` と、Windows の x64 用の `node-v26.15.0-x64.msi` がある [97]。
- **Electron と Node.js の版**: この節を書いた時点の Electron（45.7.0）の `package.json` は、`engines` に `node: >= 22.12.0` と書いている（`npm install electron` で入る `app/node_modules/electron/package.json`。版を固定していないので、後に入れると Electron の版も条件も変わりうる）。Electron は PC に入れた Node.js を使わず、自分に入っている Node.js で動く [39]。Electron 45.7.0 に入っている Node.js は 24.23.0 [103]。
- **追加ツールの選択肢が入れるもの**: 選択肢が実行するのは、Node.js のリポジトリの `install_tools.bat` と同じ名前のスクリプトと考えられる（選択肢とスクリプトの対応、インストーラに入っている版とリポジトリの main の版が同じかは、公式の文書では確かめていない）。公式のリポジトリのスクリプト `install_tools.bat` は、ネイティブモジュール（C/C++ で書かれた npm のパッケージ）をビルドするための Python と Visual Studio Build Tools を入れ、あわせて Chocolatey と Windows の更新も入ると表示する。Chocolatey を入れたあと、`choco upgrade -y python visualstudio2026-workload-vctools` を実行する。Python の版は指定していない。必要な空き容量は約 7 GiB と表示する [99]。
- **Python が要る場面**: ネイティブモジュールをビルドする道具 node-gyp が、対応している版の Python を要る。node-gyp は Node.js 自体のビルドには使わない [100]。Node.js の実行や、ネイティブのビルドの無いパッケージの導入に Python が要るとは、この 2 つの出典には書かれていない。
- **Visual Studio Build Tools のライセンス**: 条文（2025-10-01 更新）は、使うには Visual Studio の製品（Community・Professional・Enterprise）のどれかの有効なライセンスが要るとする。例外として、ライセンスが無くても、第三者が OSI の承認したオープンソースのライセンスで公開し、自分のアプリのビルドに合理的に要る C++ の部品（Open Source Dependencies）は、ビルドに使える [101]。Community は、大企業（PC が 250 台を超えるか、年の売上が 100 万ドルを超える組織）では、オープンソースへの貢献・学術研究・教室での学習に限られる（製品のページの説明）[102]。
- **取り除き方**: Visual Studio の製品を1つ消すときは、Visual Studio Installer で、その製品の「その他」→「アンインストール」を選ぶ。Installer そのものも消すのは、「インストールされているアプリ」から Visual Studio と Visual Studio Installer を消したとき [104]。`choco uninstall` は、パッケージを Chocolatey から外すだけで、ソフト本体は消さない場合がある（自動のアンインストールが働くとき、またはパッケージに削除用のスクリプトがあるときだけ本体も消す）。Chocolatey そのものの削除は、フォルダの削除と、環境変数（`ChocolateyInstall`・`ChocolateyToolsLocation`・`ChocolateyLastPathUpdate`・`PATH` の項目）の整理で、公式はとても破壊的だと警告する [105]。Chocolatey の 2 つのページは、ページを読む道具の要約を通して得たもので、原文の一字一句は確かめていない。

### 5-9. Claude が作った出力の扱い（段階 1 の絵・コード。2026-12-13 に追加）

段階 1 の顔の SVG とアプリのコードは Claude Code の出力なので、コミット・公開の前に Anthropic の規約を確かめた。

- **権利**: 個人向けの利用規約（Consumer Terms、2025-10-08 発効）の 4 節「Inputs, Outputs, Actions, and Materials」は、規約を守る限り、Outputs についての Anthropic の権利（あれば）をすべて利用者に譲渡すると書く [106]。同じ規約は、API キーとコンソールの利用には商用の規約が適用されると書く。ここでは、Claude Code を claude.ai の個人向けのプランで使う場合の、個人向けの規約を読んだ。API キーで使う場合の商用の規約は読んでいない。
- **公開・再配布**: 個人向けの規約にも、利用ポリシー（Usage Policy）にも、出力を公開・再配布することそのものを禁じる記述は見つからなかった [106][107]。関係する禁止は次の 4 つ。AI のモデルの開発・学習に使うこと（規約 3 節、ポリシー）、第三者の知的財産の侵害（規約 3 節、ポリシー）、人を欺くこと・出どころを偽ること（規約 3 節、ポリシー）、Anthropic の名前・ロゴ・商標をほかの製品やサービスに結びつけて使うこと（規約 12 節「Use of our brand」）[106][107]。
- **このプロジェクトへの当てはめ**: 顔の SVG とコードは、リポジトリに含めて公開できると判断した。条件は、ロゴやマスコットに似せないこと、README に非公式のプロジェクトだと書くこと（`CLAUDE.md` の方針と同じ）。自作の素材のライセンスは、2026-12-15 に決めた（顔の SVG はコードと同じ MIT、`docs/images/` の図は、2026-12-12 の決定〈文章 CC BY 4.0〉を図にも当てはめた。Claude の判断、`docs/qa_log.md` の 2026-12-15 の行）。
- **未確認**: 利用ポリシーのページの発効日は 2026-12-08 と表示されていた。規約の版の履歴は読んでいない。ページは、ページを読む道具を通して読んだ。引用した箇所は原文の短い抜き出しで受け取ったが、ページ全体の一字一句は確かめていない。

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
| [35] | Electron Docs「Custom Window Styles」 | https://www.electronjs.org/docs/latest/tutorial/custom-window-styles | 2026-12-12 |
| [36] | Electron Docs「BrowserWindow」（API。前半 10 万字まで） | https://www.electronjs.org/docs/latest/api/browser-window | 2026-12-12 |
| [37] | Electron Docs「Custom Window Interactions」 | https://www.electronjs.org/docs/latest/tutorial/custom-window-interactions | 2026-12-12 |
| [38] | Electron LICENSE（GitHub） | https://github.com/electron/electron/blob/main/LICENSE | 2026-12-12 |
| [39] | Electron Docs「Prerequisites」 | https://www.electronjs.org/docs/latest/tutorial/tutorial-prerequisites | 2026-12-12 |
| [40] | Electron Docs「Process Model」 | https://www.electronjs.org/docs/latest/tutorial/process-model | 2026-12-12 |
| [41] | Electron Docs「Performance」 | https://www.electronjs.org/docs/latest/tutorial/performance | 2026-12-12 |
| [42] | Electron Docs（トップ） | https://www.electronjs.org/docs/latest/ | 2026-12-12 |
| [43] | Tauri v2「Configuration reference」 | https://v2.tauri.app/reference/config/ | 2026-12-12 |
| [44] | Tauri v2「JavaScript API: window」 | https://v2.tauri.app/reference/javascript/api/namespacewindow/ | 2026-12-12 |
| [45] | Tauri v2「Prerequisites」 | https://v2.tauri.app/start/prerequisites/ | 2026-12-12 |
| [46] | Tauri v2「Window Customization」 | https://v2.tauri.app/learn/window-customization/ | 2026-12-12 |
| [47] | tauri-apps/tauri（GitHub、README・ライセンス表示） | https://github.com/tauri-apps/tauri | 2026-12-12 |
| [48] | Tauri v2「App Size」 | https://v2.tauri.app/concept/size/ | 2026-12-12 |
| [49] | Tauri v2「WebSocket」プラグイン | https://v2.tauri.app/plugin/websocket/ | 2026-12-12 |
| [50] | Tauri v2「File System」プラグイン | https://v2.tauri.app/plugin/file-system/ | 2026-12-12 |
| [51] | Tauri v2「Architecture」 | https://v2.tauri.app/concept/architecture/ | 2026-12-12 |
| [52] | Godot Docs「Window」（クラスのリファレンス） | https://docs.godotengine.org/en/stable/classes/class_window.html | 2026-12-12 |
| [53] | Godot Docs「Using WebSockets」 | https://docs.godotengine.org/en/stable/tutorials/networking/websocket.html | 2026-12-12 |
| [54] | Godot Docs「ProjectSettings」（先頭 10 万字のみ） | https://docs.godotengine.org/en/stable/classes/class_projectsettings.html | 2026-12-12 |
| [55] | Godot Docs「Importing 3D scenes」 | https://docs.godotengine.org/en/stable/tutorials/assets_pipeline/importing_3d_scenes/index.html | 2026-12-12 |
| [56] | Godot Docs「Available 3D formats」 | https://docs.godotengine.org/en/stable/tutorials/assets_pipeline/importing_3d_scenes/available_formats.html | 2026-12-12 |
| [57] | Godot Docs「System requirements」 | https://docs.godotengine.org/en/stable/about/system_requirements.html | 2026-12-12 |
| [58] | Tcl/Tk 8.6 マニュアル「wm」 | https://www.tcl-lang.org/man/tcl8.6/TkCmd/wm.htm | 2026-12-12 |
| [59] | Python Docs「tkinter」 | https://docs.python.org/3/library/tkinter.html | 2026-12-12 |
| [60] | Python Docs「History and License」 | https://docs.python.org/3/license.html | 2026-12-12 |
| [61] | Tcl/Tk「License Terms」 | https://www.tcl-lang.org/software/tcltk/license.html | 2026-12-12 |
| [62] | Python Docs「http.server」 | https://docs.python.org/3/library/http.server.html | 2026-12-12 |
| [63] | Qt 6 Docs「Qt Namespace」（WindowType・WidgetAttribute） | https://doc.qt.io/qt-6/qt.html | 2026-12-12 |
| [64] | Qt 6 Docs「QWebSocketServer」 | https://doc.qt.io/qt-6/qwebsocketserver.html | 2026-12-12 |
| [65] | Qt 6 Docs「Qt Quick 3D」 | https://doc.qt.io/qt-6/qtquick3d-index.html | 2026-12-12 |
| [66] | Qt 6 Docs「QFileSystemWatcher」 | https://doc.qt.io/qt-6/qfilesystemwatcher.html | 2026-12-12 |
| [67] | Qt 6 Docs「Qt Licensing」 | https://doc.qt.io/qt-6/licensing.html | 2026-12-12 |
| [68] | Qt for Python（pyside-setup）README | https://code.qt.io/cgit/pyside/pyside-setup.git/plain/README.md | 2026-12-12 |
| [69] | GitHub「TeXmeijin/claude-code-mascot-statusline」（リポジトリのページ〈ライセンスの表示〉・README・`hooks/hooks.json`・`src/cli/hook-state-writer.ts`・`src/lib/` の `state.ts`・`constants.ts`・`fs.ts`・`types.ts`・`usage.ts`・`transcript.ts`） | https://github.com/TeXmeijin/claude-code-mascot-statusline | 2026-12-12 |
| [70] | GitHub「DecoudJuan/Claude-pet」（README・LICENSE・`app/hook.js`・`app/sessions.js`・`AVATARS.md`・`SECURITY.md`） | https://github.com/DecoudJuan/Claude-pet | 2026-12-12 |
| [71] | GitHub「wkai2573/claude-pet」（README・LICENSE・`claude_pet/hook.py`・`claude_pet/chat.py` の前半） | https://github.com/wkai2573/claude-pet | 2026-12-12 |
| [72] | GitHub「nervouna/claude-pet」（README・LICENSE・`scripts/hooks.mjs`・`src/main/server.js`・`src/main/main.js`・`src/renderer/model.js`） | https://github.com/nervouna/claude-pet | 2026-12-12 |
| [73] | GitHub「xtrimsystems/claude-pet」（README・LICENSE・`hooks/state-hook.sh`・`claude_bridge.py`・`main.py`・`pet_window.py` の前半・`sprites/README.md`） | https://github.com/xtrimsystems/claude-pet | 2026-12-12 |
| [74] | GitHub「Kunnatam/V1R4」（README・LICENSE・`server/hooks/notify.sh`・`server/hooks/status.sh`・`src-tauri/tauri.conf.json`・`package.json`・`server/pyproject.toml`・`server/src/claude_voice/server.py`） | https://github.com/Kunnatam/V1R4 | 2026-12-12 |
| [75] | Tauri v2「Webview Versions」 | https://v2.tauri.app/reference/webview-versions/ | 2026-12-12 |
| [76] | Tauri v2「JavaScript API: menu」（前半 約 8 万字まで） | https://v2.tauri.app/reference/javascript/api/namespacemenu/ | 2026-12-12 |
| [77] | Electron Docs「Menu」（API） | https://www.electronjs.org/docs/latest/api/menu | 2026-12-12 |
| [78] | Node.js Docs「File system」（`fs.watch`・`fs.watchFile` の節） | https://nodejs.org/api/fs.html | 2026-12-12 |
| [79] | Electron Docs「Process Model」 | https://www.electronjs.org/docs/latest/tutorial/process-model | 2026-12-12 |
| [80] | VOICEVOX「voicevox_engine」README（GitHub） | https://github.com/VOICEVOX/voicevox_engine | 2026-12-12 |
| [81] | piper1-gpl「docs/API_HTTP.md」 | https://github.com/OHF-Voice/piper1-gpl/blob/main/docs/API_HTTP.md | 2026-12-12 |
| [82] | piper1-gpl「docs/VOICES.md」 | https://github.com/OHF-Voice/piper1-gpl/blob/main/docs/VOICES.md | 2026-12-12 |
| [83] | three.js manual「Installation」 | https://threejs.org/manual/pages/installation.html | 2026-12-12 |
| [84] | tauri-apps/tauri issue #13070「Transparent Window Support Click-Through」 | https://github.com/tauri-apps/tauri/issues/13070 | 2026-12-12 |
| [85] | tauri-apps/tauri issue #6164「Add forward option to `setIgnoreCursorEvents`」 | https://github.com/tauri-apps/tauri/issues/6164 | 2026-12-12 |
| [86] | tauri-apps/tauri issue #15947（Windows 10 の透過・最前面のウィンドウが黒くなる不具合の報告） | https://github.com/tauri-apps/tauri/issues/15947 | 2026-12-12 |
| [87] | Microsoft Learn「Introduction to Microsoft Edge WebView2」 | https://learn.microsoft.com/en-us/microsoft-edge/webview2/ | 2026-12-12 |
| [88] | Claude Code Docs「Settings」 | https://code.claude.com/docs/en/settings | 2026-12-13 |
| [89] | Claude Code Docs「Plugins」 | https://code.claude.com/docs/en/plugins | 2026-12-13 |
| [90] | Electron Docs「Building your First App」 | https://www.electronjs.org/docs/latest/tutorial/tutorial-first-app | 2026-12-13 |
| [91] | Electron Docs「Packaging Your Application」 | https://www.electronjs.org/docs/latest/tutorial/tutorial-packaging | 2026-12-13 |
| [92] | Node.js Docs「Test runner」 | https://nodejs.org/api/test.html | 2026-12-13 |
| [93] | Node.js「Download Node.js」 | https://nodejs.org/en/download | 2026-12-13 |
| [94] | GitHub「nodejs/node」README（Verifying binaries の節） | https://github.com/nodejs/node/blob/main/README.md | 2026-12-13 |
| [95] | Node.js のダウンロードのフォルダ（v24.24.0） | https://nodejs.org/dist/v24.24.0/ | 2026-12-13 |
| [96] | Microsoft Learn「Get-FileHash」 | https://learn.microsoft.com/en-us/powershell/module/microsoft.powershell.utility/get-filehash | 2026-12-13 |
| [97] | Node.js のダウンロードのフォルダ（v26.15.0） | https://nodejs.org/dist/v26.15.0/ | 2026-12-13 |
| [98] | GitHub「nodejs/Release」README（リリースの予定表） | https://github.com/nodejs/Release/blob/main/README.md | 2026-12-13 |
| [99] | GitHub「nodejs/node」`tools/msvs/install_tools/install_tools.bat` | https://github.com/nodejs/node/blob/main/tools/msvs/install_tools/install_tools.bat | 2026-12-13 |
| [100] | GitHub「nodejs/node-gyp」README（On Windows の節） | https://github.com/nodejs/node-gyp/blob/main/README.md | 2026-12-13 |
| [101] | Microsoft「Microsoft Diagnostic and Build Tools for Visual Studio 2026」ライセンス条文（ページから配られる DOCX） | https://visualstudio.microsoft.com/vs2026-ga-diagnostic-buildtools/ | 2026-12-13 |
| [102] | Microsoft「Visual Studio Community」 | https://visualstudio.microsoft.com/vs/community/ | 2026-12-13 |
| [103] | Electron Releases | https://releases.electronjs.org/ | 2026-12-13 |
| [104] | Microsoft Learn「Uninstall or remove Visual Studio」 | https://learn.microsoft.com/en-us/visualstudio/install/uninstall-visual-studio | 2026-12-13 |
| [105] | Chocolatey Docs「Uninstalling Chocolatey」と「Uninstall Command」 | https://docs.chocolatey.org/en-us/choco/uninstallation ・ https://docs.chocolatey.org/en-us/choco/commands/uninstall | 2026-12-13 |
| [106] | Anthropic「Consumer Terms of Service」（Effective Oct 8, 2025） | https://www.anthropic.com/legal/consumer-terms | 2026-12-13 |
| [107] | Anthropic「Usage Policy」 | https://www.anthropic.com/legal/aup | 2026-12-13 |

[1] の本文中の節の見出しは、本文の各主張の末尾に括弧で示した。取得は、ページを読む道具（WebFetch）が小さなモデルで要約して返す形で、ページ全体（約 30 万字）を範囲を分けて複数回読んだ。要約を通しているため、細かい条件の書きぶりは原文との差がありうる。

2026-12-12 に、設計に関わる 12 の主張（`Interrupt` とその版の条件、`Stop`・`StopFailure`、`notification_type`、`PostToolUseFailure`、`PermissionRequest`、共通の項目、`SessionEnd` の時間の枠、`async`、`shell`・`args`、タイムアウト、ワークスペースの信頼、終了コード）を、別の担当が原文の文と突き合わせて点検した。11 は原文と一致した。`SessionEnd` の時間の枠の上限の書き方を直し、`idle_prompt` の条件を補った。

2026-12-12 に、調査②の主な主張（Krita の条件、Live2D の売上の条件・出力の所有・拡張型アプリの定義・サンプル素材の再配布、Inochi2D の例のモデル、Godot、VOICEVOX とずんだもんの規約、Piper の声のライセンス）を、別の担当が原文の文と突き合わせて点検した。原文と食い違うものは無かった。Live2D のサンプル素材の再配布にオリジナルキャラクターの例外を補い、Inochi2D の例のモデルの入手先の言い方を原文に合わせた。

2026-12-12 に、調査③の主な主張（Electron の透過の制約・`setIgnoreMouseEvents`・`skipTaskbar`・要素ごとの切り替えの例、Tauri の `setIgnoreCursorEvents`・`skipTaskbar`・`shadow`・`noRedirectionBitmap`、Godot の透過の条件・`mouse_passthrough`・`mouse_passthrough_polygon`、Tcl/Tk の `wm attributes`、Qt の `WA_TranslucentBackground`、Qt Quick 3D のライセンス）を、別の担当が原文の文と突き合わせて点検した。原文と食い違うものは無かった。Electron の WebGL の設定を確認済みに改め、Tauri の `setIgnoreCursorEvents` の範囲を「記述なし」に改めた。Qt の `WindowDoesNotAcceptFocus`・`WindowTransparentForInput` の記述は、ページが長く点検でも読み切れず、確かめきれていない。

2026-12-12 に、調査④の主な主張（[69] の使用量の取得と認証情報の読み方、[72] のフックが入力を丸ごと送ることと README の断り書き、[74] の `transparent` の設定とトランスクリプトの読み方・ログ、[71] のファンアートの記述、[73] の追加の素材と謝辞・フックが読む項目、[70] の保存する項目・`PreToolUse` を使わない判断・更新の確認）を、別の担当が原文の文と突き合わせて点検した。原文と食い違うものは無かった。[70] の更新の確認の頻度を、原文に合わせて「多くても 24 時間に 1 回」に改めた。
