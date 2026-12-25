# 段階 1 の試作を動かす（Windows）

> 位置づけ: 前の章「[Node.js と Electron の準備（Windows）](nodejs_electron.md)」の続きの、試作の段階 1（状態ごとの静止画の切り替え）を動かす章の下書きです。clone したリポジトリのアプリを起動し、Claude Code のフックを登録して、Claude Code の状態に合わせて顔が変わることを確かめます。各部分の仕組みの解説は、後の章で扱います（作成中）。のちに教科書の本文へ統合します。
>
> 期待する結果の出どころ: 2-2 節と 2-3 節のテストの表示は 2026-12-25 に、Windows で実行して確かめた表示です（件数は、テストを足すたびに変わるので `（数）` と書いています）。3〜6 節は、2026-12-20 に、アバターが 1 体だけだった前の版を Windows の実機（Claude Code 2.1.353）で動かし、アプリの起動と操作（3 節）、フォルダの照合（4 節）、前からの設定にフックを足すコマンド（5-3 節）、`/hooks` の一覧（5-4 節）、起動し直したセッションの行がメニューに出ること（6-1 節。頼みごとを送って完了したあとに見た）、待機・考え中・ツールの実行中・判断待ち・完了の顔（6-2・6-3 節）、完了のあと何もしないと待機へ戻ること（6-2 節）、考え中（青）からの中断で待機に戻ること（6-4 節）、状態のファイルの項目（6-5 節）、`/exit` でメニューが「セッションはありません」に戻ること（6-6 節）を確かめました。設定のファイルが無いときに例を写す手順（5-3 節）、起動した直後、何も送らないうちに行が出ること（6-1 節）、承認を拒否したときの顔（6-3 節）、ツールの実行中（紫）からの中断（6-4 節）、複数のセッション（6-7 節）は、コードと公式の文書からの想定で、まだ確かめていません。アプリ・状態のフォルダ・環境変数の名前は、実機で確かめたあとに今のものへ変えました。変えたあとの実機では、アプリの起動と、顔が青（考え中）から緑（完了）に変わることだけを確かめています。2026-12-22 には、別の PC でもアプリを動かせました。その PC では `npm` が PowerShell の実行ポリシーで止まったので、`npm.cmd` を使いました（どの節まで確かめたかの記録はありません）。7 節（ほかのリポジトリでの登録）は、同じ日に、設定を書くコマンドと、書いた設定のコマンドで状態のファイルができることを一時フォルダで確かめました。ほかのリポジトリで Claude Code を起動して顔が変わることは、まだ確かめていません。8 節（更新）は、2026-12-25 に、フックの登録を入れ替えるコマンドだけを、一時フォルダの設定のファイルで確かめました。更新の全体を通しては、まだ確かめていません。2026-12-25 に、アバターを Claude Code ごとに出す形へ変えました。変えたあとの版は、自動テストと、状態の書き先を一時フォルダにした `claude -p` でフックがプロセスの番号を書くことだけを確かめていて、アプリの画面はまだ実機で確かめていません（3 節と 6 節の、アバターの数・キャラクター・メニューの表示・ドラッグ・クリックの通過・位置の保存・終了は、コードからの想定です）。実機の表示が違うときは、実機を優先してください。

前提: 前の章の 1 節（Git for Windows）と 2 節（Node.js 26）を終えていること。Claude Code が入っていて、このリポジトリのフォルダで起動できること。前の章の 3〜6 節（プロジェクトを一から作る流れ）は、この章では要りません。clone したリポジトリには、作り終えた `app/` が入っているためです。

この章では、2 種類の端末を使います。コードの枠の言語が `powershell` のものは PowerShell で、`bash` のものは Git Bash（Git for Windows に含まれる bash の端末）で実行します。PowerShell で `bash` と打つと、WSL の bash が動く PC があります。この試作のフックは Git Bash で動くので、bash のコマンドは Git Bash の端末で実行してください。

## 0. 学習目標と完了条件

この章を終えると、次の状態になります。

1. アプリとフックの自動テストが、すべて通る
2. アプリを起動すると、画面の右下に顔が出る。顔はドラッグで動かせ、右クリックのメニューから終了できる
3. フックを登録した Claude Code のセッションで、顔が考え中・ツールの実行中・判断待ち・完了に変わる
4. 状態のファイルに、セッションの ID・状態・時刻・再開の印（再開したセッションかどうか）・プロセスの番号と開始時刻だけが書かれていること（6-5 節で読みます）を、自分の目で確かめている

## 1. 全体像

Claude Code で何かを頼むと、Claude Code は「入力を受け取った」「ツールを使う」「応答を終えた」といった節目ごとに、設定に書かれたコマンドを呼べます。この仕組みをフックと呼びます。この試作では、フックから小さな bash のスクリプトを呼び、いまの状態を 1 つのファイルに書かせます。デスクトップの隅に置いた Electron のアプリは、そのファイルを 0.5 秒ごとに読み、状態に合った顔の絵に切り替えます。顔は、動いている Claude Code ごとに 1 体ずつ出ます。フックとアプリは、ファイルを通してだけつながっています。そのため、アプリを閉じていても Claude Code の動作は変わらず、アプリはあとから起動しても、いまの状態を読んで表示できます。

<img src="../images/run_prototype_flow.svg" alt="段階 1 の試作の流れ。Claude Code が状態の変わり目にフックを呼び、フックのスクリプト avatar-state.sh が状態のフォルダの session_id ごとのファイルに状態だけを書き、Electron のアプリがそれを 0.5 秒ごとに読んで顔の絵を切り替える">

図の下の灰色の文字は、その部分を扱うこの章の節です。この章は、図の右から 2 つめの箱から左へ進みます。先にアプリを起動して（3 節）、アプリが読むフォルダとフックが書くフォルダが同じかを確かめ（4 節）、最後にフックを登録して Claude Code を起動し直し（5 節）、頼みごとを送って顔が変わることを確かめます（6 節）。

<details>
<summary>同じ図の mermaid 版</summary>

```mermaid
flowchart LR
  A["Claude Code<br>状態が変わると<br>フックを呼ぶ<br>（5 節で起動し直す）"] --> B["フックのスクリプト<br>avatar-state.sh<br>（5 節で登録する）"]
  B --> C["状態のフォルダ<br>&lt;session_id&gt;.json<br>（状態だけを書く）<br>（4 節で場所を確かめる）"]
  C --> D["Electron のアプリ<br>0.5 秒ごとに読む<br>（3 節で起動する）"]
  D --> E["顔<br>SVG の絵を<br>切り替える<br>（6 節で確かめる）"]
```

</details>

## 2. 依存の導入と自動テスト

### 2-1. 依存の導入

clone した直後の `app/` には、Electron などのパッケージ（`node_modules/`）が入っていません。`node_modules/` は `.gitignore` で除外していて、リポジトリに含めていないためです。PowerShell で、clone したフォルダの `app/` に移動し、`npm.cmd ci` を実行します。

```powershell
cd <clone した場所>\app
```

```powershell
npm.cmd ci
```

`npm` ではなく `npm.cmd` と打つのは、PowerShell の実行ポリシー（スクリプトの実行を制限する設定）で止まらないようにするためです。PowerShell で `npm` と打つとスクリプトの `npm.ps1` が選ばれ、制限のある PC ではエラーになります。`npm.cmd` は同じ働きのバッチファイルで、この制限を受けません。実行ポリシーを緩める必要はありません。

`npm.cmd ci` は、`package-lock.json` に記録された版のとおりにパッケージを入れるコマンドです。`npm install` と違って `package-lock.json` を書き換えないので、手元の版が、リポジトリに記録した版とそろいます（npm の動作。この章の出典には書かれていません）。`node_modules/` が既にあるときは、それを消してから入れ直します。

**期待する結果**

最後に、入れたパッケージの数を示す行が表示され、プロンプトに戻ります（npm の動作の想定で、表示は確かめていません）。

```text
added （数） packages ...
```

読み方: `ERR!` を含む行が出ずにプロンプトに戻れば、パッケージは導入できています。この時点では、Electron の本体（実行ファイル）はまだ入っていません。3 節で初めて起動するときに、自動でダウンロードされます。

### 2-2. アプリの単体テスト

同じ `app/` で、次を実行します。ウィンドウは開きません。状態のファイルを読む処理と、どの顔を出すかを決める処理を、一時フォルダを使って確かめます。

```powershell
npm.cmd test
```

**期待する結果**

テストの名前の行が `✔` 付きで並び、最後に件数が表示されます。

```text
✔ 4 体までは被らず、5 体目からは黒子 (9.2133ms)
（中略）
ℹ tests （数）
ℹ suites 0
ℹ pass （数）
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 2007.2696
```

読み方: `fail 0` なら、すべて通っています。件数と時間は、版や PC によって変わります。`tests` と `pass` は同じ数になります。

### 2-3. フックのテスト

Git Bash の端末を開き、clone したフォルダに移動して、フックのテストを実行します。Git Bash では、`D:\work\agent-state-avatar` のような Windows のパスを `/d/work/agent-state-avatar` の形で書きます（Git Bash の書き方。この章の出典には書かれていません）。

```bash
cd <clone した場所>
```

```bash
bash hooks/test/test-avatar-state.sh
```

このテストは、一時フォルダの中でスクリプトにダミーの入力を渡し、書かれたファイルを確かめます。ダミーの入力にはプロンプトの文も入れてあり、それがファイルに書かれないことも確かめます。

**期待する結果**

次の 2 行が表示されます。

```text
（claude.exe の外で実行したので、.proc は書かれなかった）
成功: （数） 件 / 失敗: 0 件
```

読み方: `失敗: 0 件` なら、すべて通っています。失敗したときは、その前に失敗した項目の行が表示されます。1 行めは、Claude Code のプロセスを探す部分は、このテストでは確かめていないという意味です。その部分は、6-5 節で `.proc` のファイルを見て確かめます。

## 3. アプリを起動する

PowerShell で `app/` に移動し、次を実行します。

```powershell
npm.cmd run start
```

**期待する結果**

初回は、先に `Downloading Electron binary...` と表示され、ダウンロードが終わるまで待ちます（導入したパッケージのコードからの想定で、表示は確かめていません）。

端末に、アプリが読む状態のフォルダが表示されます。既定は、ユーザーの一時フォルダ（下の表示の `<一時フォルダ>`。Node.js が一時フォルダとして返す場所）の下の `agent-state-avatar` です。

```text
[avatar] 状態のフォルダ: <一時フォルダ>\agent-state-avatar
```

あわせて、メインのディスプレイ（Windows の設定で「メイン ディスプレイ」にした画面）の右下に、眠った白い顔が出ます。動いている Claude Code がまだ見つからないという意味です（フックを登録した Claude Code が既に動いていれば、代わりにキャラクターが出ます）。顔のウィンドウには枠もタスクバーのボタンも無く、ほかのウィンドウより常に手前に表示されます。アプリが動いている間、端末はプロンプトに戻りません。

読み方: 表示されたフォルダのパスを控えておきます。4 節で使います。このフォルダは、まだ無くても構いません。アプリは、フォルダが無いときは作らずに待ちます。

起動したら、次の 4 つを試します。

1. **クリックの通過**: 顔の外側（ウィンドウの四隅の透明なところ）をクリックすると、顔の後ろにあるウィンドウがクリックされます。顔の上では、カーソルが手の形に変わります
2. **ドラッグ**: 顔の上で左ボタンを押したまま動かすと、顔が付いてきます。離した位置はキャラクターごとに保存され、次に起動したときも同じ位置に出ます。保存した位置が画面の外になったとき（画面の構成を変えたときなど）は、右下の既定の位置に戻ります。覚えた位置に別のアバターがいるときは、重ならない所に出ます
3. **右クリックのメニュー**: 顔の上で右クリックすると、メニューが出ます。まだフックを登録していないので、「動いている Claude Code はありません」と出ます。一番下に「終了（すべてのアバターを閉じる）」があります
4. **終了**: メニューの「終了」を選ぶと、顔が消え、端末がプロンプトに戻ります

```text
動いている Claude Code はありません
────────
終了（すべてのアバターを閉じる）
```

読み方: 4 つとも書いたとおりに動けば、アプリの側は準備ができています。メニューの「終了」が効かないときは、端末で Ctrl+C を押して止めます。

確かめ終えたら、もう一度 `npm.cmd run start` で起動し、そのまま 6 節まで動かしておきます。

## 4. 状態のフォルダが同じかを確かめる

フックのスクリプトは、Git Bash の `/tmp/agent-state-avatar` に状態を書きます。アプリは、Node.js が返す一時フォルダ（`os.tmpdir()`）の下の `agent-state-avatar` を読みます。この 2 つは、ふつうは同じ Windows のフォルダを指しますが、そうなると保証する記述は見つかっていません。そこで、Git Bash で `/tmp/agent-state-avatar` が Windows のどのフォルダに当たるかを表示させ、3 節で控えたパスと比べます。`cygpath -w` は、Git Bash のパスを Windows のパスに直して表示するコマンドです。

```bash
cygpath -w /tmp/agent-state-avatar
```

**期待する結果**

Windows の形のパスが 1 行表示されます（3 節の表示と同じ形を想定しています。`<一時フォルダ>` の部分は、実際のフォルダのパスで表示されます）。

```text
<一時フォルダ>\agent-state-avatar
```

読み方: 3 節で控えたパスと同じなら、フックが書いたファイルをアプリが読めます。5 節へ進みます。片方に `~1` のような短い名前が含まれて文字が違うときは、6-1 でセッションが出るかで判断して構いません。

違ったときは、両方に同じフォルダを教えます。フックとアプリは、どちらも環境変数 `AGENT_AVATAR_STATE_DIR` があれば、既定の代わりにそのフォルダを使います。

- アプリの側: `npm.cmd run start` の前に、同じ PowerShell で `$env:AGENT_AVATAR_STATE_DIR = '<フォルダ>'` を実行します（その PowerShell のウィンドウの中だけで効きます）
- フックの側: Claude Code を起動する PowerShell で、`claude` を打つ前に、同じ `$env:AGENT_AVATAR_STATE_DIR = '<フォルダ>'` を実行します。フックは、その Claude Code から環境変数を受け継ぎます。値は、アプリの側と同じ Windows の形のパスにします（Git Bash のスクリプトが Windows の形のパスで書けるかは、この章では確かめていません）

`AGENT_AVATAR_STATE_DIR` には、このアバター専用の新しいフォルダを指してください。ホームや作業フォルダのような、ほかのファイルがあるフォルダは指さないでください。アプリは、古くなった状態のファイルをこのフォルダから消すためです（消すのは、終わったセッションのものと、12 時間以上更新の無いもののうち、中身もこのアバターのファイルとして読めたものと、書き込みの途中で残った決まった形の名前の一時ファイルだけです）。なお、違ったときのこの対処は、この章では確かめていません。

## 5. フックを登録する

### 5-1. どこに書くか

フックは、Claude Code の設定のファイルの `hooks` の欄に書きます。設定のファイルには置き場がいくつかあり、置き場によって効く範囲が違います [1]。

| 置き場 | 効く範囲 | 共有 |
|---|---|---|
| `~/.claude/settings.json` | その PC のすべてのプロジェクト | しない |
| `.claude/settings.json`（このリポジトリの中） | このプロジェクト | リポジトリに入れて共有する |
| `.claude/settings.local.json`（このリポジトリの中） | このプロジェクト | しない（`.gitignore` で除外） |

この章では、3 つめの `.claude/settings.local.json` に書きます。共有の `.claude/settings.json` に書くと、リポジトリを clone しただけの人の PC でもスクリプトが動いてしまうためです。手元だけの設定に書けば、自分で手順を読んで登録した人の PC でだけ動きます。その代わり、フックが効くのは、このリポジトリのフォルダで起動した Claude Code のセッションだけです。ほかのフォルダで起動したセッションの状態は、顔に出ません。ほかのリポジトリでも使うときは、先にこの章の 6 節までを終えてから、7 節の手順で登録します。例の JSON をそのまま写すだけでは動きません。

### 5-2. 書く中身を読む

登録の例を `hooks/settings.local.example.json` に置いています。Claude Code は、このファイルを自動では読みません。登録の前に、例と、例が呼ぶスクリプト `hooks/avatar-state.sh` を開いて読んでください。設定に書いたコマンドは、自分の権限で動くためです。

例は、次の 10 のイベントに、それぞれ 1 つのコマンドを登録します。どれも `bash "$CLAUDE_PROJECT_DIR/hooks/avatar-state.sh" <引数>` の形で、引数だけが違います。`$CLAUDE_PROJECT_DIR` は、Claude Code がフックに渡す環境変数で、プロジェクトのフォルダ（ここでは clone したフォルダ）を指します [1]。

| イベント | いつ起きるか | 引数 | 顔 |
|---|---|---|---|
| SessionStart | セッションを始めたとき | start | 待機 |
| UserPromptSubmit | 入力を送ったとき | thinking | 考え中 |
| PreToolUse | ツールを使う直前 | tool | ツールの実行中 |
| PostToolUse | ツールが成功したあと | thinking | 考え中 |
| PostToolUseFailure | ツールが失敗したあと | thinking | 考え中 |
| Notification（`permission_prompt`） | 承認を待つ通知が出たとき | waiting | 判断待ち |
| Stop | 応答を終えたとき | done | 完了（サブエージェントが裏に残っている間は、考え中） |
| StopFailure | API のエラーで応答が終わったとき | failed | 失敗 |
| Interrupt | Esc などで応答を中断したとき（Claude Code 2.1.335 以降） | interrupted | 待機 |
| SessionEnd | セッションを終えたとき | end | （状態のファイルを消す） |

Interrupt を除く各コマンドには `"async": true` を付けています。フックの完了を待たずに Claude Code が先へ進む指定で [1]、アバターの更新が Claude Code の動作を遅らせないようにするためです。Interrupt では `async` が無視される [1] ので、付けていません。

フックが標準入力で受け取る JSON には、送った文やツールの入力も入っています。スクリプトは、そのうち `session_id`（セッションの ID）と、開始のときの `source`（新しく始めたか、再開したか）だけを取り出します。開始のときは、親のプロセスをたどって `claude.exe` の番号と開始時刻も調べます。アプリが、その Claude Code が動いているかを確かめるためです。応答を終えたときは、裏に残っている作業の種類にサブエージェントがあるかだけを調べ、その結果は顔の状態にだけ使います。プロンプトやコマンドの中身は、ファイルに書かず、表示もしません。何があっても終了コード 0 で終わるので、Claude Code の動作を止めることもありません。

### 5-3. 設定のファイルに写す

PowerShell で、clone したフォルダに移動し、手元の設定のファイルが既にあるかを確かめます。

```powershell
cd <clone した場所>
```

```powershell
Test-Path .claude\settings.local.json
```

**期待する結果**

`True`（ある）か `False`（無い）のどちらかが表示されます。

```text
False
```

読み方: 表示によって、次のどちらかを行います。

**`False` のとき**は、例のファイルをそのまま写します。

```powershell
Copy-Item hooks\settings.local.example.json .claude\settings.local.json
```

**`True` のとき**は、前からの設定（許可の一覧など）が入っているので、上書きしません。先にリポジトリの外へバックアップを取ります。リポジトリの中にバックアップを置くと、`.gitignore` で除外されていないので、誤ってコミットするおそれがあります。

先に `Test-Path $HOME\agent-state-avatar.settings.local.json.bak` を実行し、`True` なら、前のバックアップを別の名前に変えてから取ります。

```powershell
Copy-Item .claude\settings.local.json $HOME\agent-state-avatar.settings.local.json.bak
```

そのあと、clone したフォルダで、次の 4 行を 1 行ずつ順に実行します。前からの設定と例のファイルを読み、前からの設定に例の `hooks` の欄を足して、書き戻します。

```powershell
$settings = Get-Content .claude\settings.local.json -Raw -Encoding UTF8 | ConvertFrom-Json
```

```powershell
$example = Get-Content hooks\settings.local.example.json -Raw -Encoding UTF8 | ConvertFrom-Json
```

```powershell
$settings | Add-Member -NotePropertyName hooks -NotePropertyValue $example.hooks
```

```powershell
[IO.File]::WriteAllText("$PWD\.claude\settings.local.json", ($settings | ConvertTo-Json -Depth 20))
```

**期待する結果**

4 行とも、何も表示されずにプロンプトに戻ります。

読み方: 途中で赤い文字のエラーが出たら、次の行へ進まずに止めます。ファイルを書き換えるのは 4 行めだけなので、それまでに止めれば、設定は元のままです。書き戻すと、字下げの幅や空白は変わりますが、設定の内容は変わりません。

3 行めで `hooks` が既にあるという意味のエラーが出たときは、前から別のフックを登録しています。4 行めは実行せず、エディタで `.claude\settings.local.json` を開いて手で足します。`"hooks"` を 2 つにせず、例の各イベントの項目を、既にある `"hooks"` の中に足します。項目の間には `,` が要ります。同じイベントが既にあるときは、そのイベントの配列に、例の配列の要素（`PreToolUse` などでは `"matcher"` の行も含む `{ … }`）を 1 つ足します。

どちらの場合も、書き終えたら、ファイルが JSON として読めるかを確かめます。

```powershell
Get-Content .claude\settings.local.json -Raw -Encoding UTF8 | ConvertFrom-Json | Out-Null
```

**期待する結果**

何も表示されずに、プロンプトに戻ります（PowerShell の動作。この章の出典には書かれていません）。

読み方: 赤い文字のエラーが出たら、JSON の書き方に誤りがあります（`,` の過不足、括弧の対応など）。エラーの文に出る位置の近くを直してから、もう一度確かめます。

### 5-4. 登録されたかを確かめる

Claude Code を起動しているときは、`/exit` で終えます。そのあと、clone したフォルダで Claude Code を新しく起動します。設定のファイルの変更は、起動中のセッションにもふつうは自動で反映されます [2] が、セッションの開始のイベント（SessionStart）は起動したときにしか起きないため、ここでは新しく起動します。

このフォルダで Claude Code を初めて起動すると、フォルダを信頼するかを尋ねる画面が出ます。信頼するまで、フックは動きません [1]（Workspace trust）。信頼すると、リポジトリの共有の設定（`.claude/settings.json`）も効くようになります。信頼する前に、そのファイルを開いて中身を読んでください（このリポジトリでは、履歴の書き換え・ブランチやファイルの消去などの git の操作と、リモートの URL や Git の設定の一覧の表示を拒否する設定（`permissions.deny`）だけが入っています）。

起動したら、入力の欄に `/hooks` と打ちます。設定されたフックの一覧が開きます [2]。

**期待する結果**

イベントごとに、5-2 の表の 10 のイベントが並び、それぞれに `avatar-state.sh` のコマンドが登録されています（2026-12-20 に実機の一覧で、画面に見えた 8 行を確かめました。残りの 2 行は隠れていて、直接には見ていません。一覧の上に出る件数には、自分の設定に前からあるフックも含まれるので、10 より多いことがあります）。

読み方: 10 のイベントに `avatar-state.sh` が見えれば、登録できています。行が多いと一部が隠れ、「more」と出ます。上下に動かして残りを見ます（この操作で残りが出ることは、確かめていません）。コマンドの前の `[Local]` は、`.claude\settings.local.json` に登録したものを表します。`[User]` は、自分の PC 全体の設定にあるフックです。一覧は見るためのもので、ここで設定は変わりません。一覧を閉じてから 6 節へ進みます。

## 6. 顔が変わることを確かめる

3 節のアプリを動かしたまま、5-4 で起動した Claude Code で、次を順に試します。顔の色は、待機が灰色がかった青、考え中が青、ツールの実行中が紫（小さな歯車付き）、判断待ちが黄色（「?」付き）、完了が緑、失敗が赤です。

### 6-1. セッションの開始

5-4 で起動した時点で、SessionStart のフックが動いています。

**期待する結果**

起動から数秒で、眠った顔が、灰色がかった青のキャラクター（待機。最初は「ねこ」）に替わります。右クリックすると、次のメニューが出ます。

```text
待機  起動 （時:分）  ID （ID の先頭 8 文字）
────────
キャラクター（今はねこ）
✓ ねこ
  うさぎ
  くま
  ロボット
────────
終了（すべてのアバターを閉じる）
```

読み方: キャラクターが出れば、フックからアプリまでがつながっています。眠った顔のままなら、末尾の「うまくいかないとき」を見ます。一番上の行の起動した時刻と ID で、どの Claude Code のアバターかを見分けられます。キャラクターの名前を選ぶと、その場で入れ替わります。

### 6-2. 考え中・ツールの実行中・完了

Claude Code に、ファイルを読む頼みごとを送ります。例:

```text
hooks/README.md を読んで、3 行で要約してください
```

**期待する結果**

送った直後に顔が青（考え中）になり、ファイルを読む間は紫（ツールの実行中）になり、読み終えると青に戻ります。応答を終えると緑（完了）になり、60 秒たつと待機の顔に戻ります。

読み方: ファイルを読むような短いツールは、アプリが読む間隔（0.5 秒）より早く終わることがあり、紫の顔が一瞬しか出ないか、出ないことがあります。60 秒は試作の仮の値です（`docs/provisional_values.md`）。

サブエージェント（Claude Code が作業を任せる、別に動く Claude）が裏で動いているときは、応答を終えても青（考え中）のままで、すべて終わって最後の応答を終えると緑になります。Claude Code が応答の終わりにフックへ渡す情報に、まだ動いている作業の種類が入っている [1] ので、それを見て決めています。青の間でも、次の入力は送れます。サブエージェントを途中で止めたときは、青のまま残るおそれがあります。次の入力を送れば、顔はまた変わります（この段落は、テストと公式の文書からの想定で、実機では確かめていません）。

### 6-3. 判断待ち

承認が要る頼みごとを送ります。既定の許可の設定では、ファイルを作る操作に承認が要ります（Claude Code の既定の動作。この章の出典には書かれていません）。例:

```text
local/ に hello.txt というファイルを作ってください
```

承認を求める画面が出たら、すぐには答えずに、キーボードに触れないで 10 秒ほど待ちます。

**期待する結果**

承認を求める画面が出て、キーを打たない時間が約 6 秒続くと、顔が黄色（判断待ち）になります。端末で使う Claude Code は、キーを打つたびに待ち時間を数え直し、端末の前から離れているように見えるときだけ通知を出すためです [1]。黄色になるまでの間は、ツールを使う直前のフックが動いているので、紫（ツールの実行中）のままです。キーを打っていると、この時間が延びます。黄色になったのを確かめたら、承認します。ファイルが作られ、応答を終えると顔は緑（完了）になります。`local/` は `.gitignore` で除外しているので、作られたファイルはコミットされません。試し終えたら `local\hello.txt` を消して構いません。

読み方: 承認を求める画面が出なかったときは、手元の許可の設定で、その操作が既に許されているか、承認を自動で済ませるモードになっています。通常のモードに切り替える（入力の欄で Shift+Tab を押すたびに、モードが替わります）か、別の操作（許可の一覧に無いコマンドの実行など）で試します。

承認したあとも、ツールが終わるまでは黄色のまま残る見込みです。承認したことを知らせるフックを登録していないためです（コードからの想定で、確かめていません）。黄色になる前に返答したときは、黄色が遅れて出て、次のツールや次の入力まで残ることがあります。（使っていて黄色のまま止まったことからの推定で、原因は確かめていません）このアプリは、CLI から目を離している使い方を想定しているので、この場合の対策は入れていません。

拒否したときの顔は、この章では確かめていません。拒否が中断として扱われると、応答の終わりのフック（Stop）の代わりに Interrupt が起きる [1] ので、待機に戻る見込みです。

失敗の顔（赤）は、API のエラーで応答が終わったとき（StopFailure）にだけ出ます [1]。わざと起こす方法が無いので、この章では確かめません。スクリプトが `failed` の状態を書くことは、2-3 節のテストで確かめています。

### 6-4. 中断

時間のかかる頼みごとを送り、顔が青（考え中）か紫（ツールの実行中）の間に Esc を押して中断します。

**期待する結果**

顔が、灰色がかった青（待機）に戻ります。

読み方: 青や紫のまま残るときは、Claude Code の版を `claude --version` で確かめます。Interrupt のフックは 2.1.335 以降で動きます [1]。`Ctrl+Enter` で、待っているメッセージを送って中断したときは、Interrupt は起きません [1]。送った直後や、ツールの実行中の中断では、裏で動いているフックが後から書いて、青や紫のまま残るおそれがあります（確かめていません）。次の入力を送れば、顔はまた変わります。

### 6-5. 状態のファイルを読む

フックが書いたファイルを、自分の目で確かめます。Git Bash で、状態のフォルダの中身を表示します（4 節で `AGENT_AVATAR_STATE_DIR` を設定したときは、そのフォルダを指します）。

```bash
ls -a /tmp/agent-state-avatar
```

```bash
cat /tmp/agent-state-avatar/*.json
```

**期待する結果**

フォルダには、セッションごとに `<セッションの ID>.json`・`<セッションの ID>.started`・`<セッションの ID>.proc` の 3 つがあります。`.json` の中身は、次の形の 1 行です（2026-12-20 に実機で、項目がこの 4 つだけなことを確かめました）。

```text
{"session_id":"（セッションの ID）","state":"done","time":（UNIX 秒）,"resumed":false}
```

読み方: 項目は、セッションの ID（`session_id`）、状態（`state`）、書いた時刻（`time`。1970 年からの秒数）、再開したセッションかの印（`resumed`）の 4 つだけです。6-2 や 6-3 で送った文は、状態のフォルダのどのファイルにも書かれていません（Claude Code そのものの会話の記録には残ります）。`.started` には、セッションを始めた時刻（同じく秒数）が 1 行入っています。`.proc` には、Claude Code のプロセスの番号（`pid`）と、プロセスとセッションの開始時刻（1970 年からのミリ秒数）が入っています。中身は `cat /tmp/agent-state-avatar/*.proc` で見られます。アプリは、このプロセスが動いているものだけを表示します。

### 6-6. セッションの終了

Claude Code で `/exit` と打って終えます。

**期待する結果**

そのアバターが消えます。ほかに動いている Claude Code が無ければ、眠った顔に替わります。

読み方: アプリは、Claude Code のプロセスが終わったことを見て、アバターを消します。端末のウィンドウを閉じて終わらせたときも、プロセスが終われば同じはずです（確かめていません）。残ったファイルは、約 1 分後にアプリが片付けます。

終了のあとに、別のアバターが短い間だけ出ることがあります。このフォルダで、Claude Code を自動で呼び出す別の処理（自分で足したフックやスクリプトからの `claude -p` など）が動いたときの表示です。アバターは、人が操作するセッションと自動で動くセッションを区別しません。その処理が終われば消えます。

### 6-7. 複数のセッション（任意）

Claude Code を、このフォルダで 2 つ起動すると、アバターが 2 体になります。キャラクターは被らないように選ばれ、5 つめからは共通の「黒子」になります。それぞれ別の場所へドラッグできます。メニューで、ほかのアバターが使っているキャラクターを選ぶと、2 体のキャラクターが入れ替わります。位置は変わりません。

## 7. ほかのリポジトリでも使う（任意）

ふだん作業しているリポジトリの状態も顔に出したいときは、使いたいリポジトリごとに登録します。

### 7-1. 例をそのまま写すと動かない理由

例のコマンドにある `$CLAUDE_PROJECT_DIR` は、Claude Code を起動したフォルダを指します [1]。例を別のリポジトリにそのまま写すと、フックは、そのリポジトリの中の `hooks/avatar-state.sh` を探します。そこにスクリプトは無いので、状態のファイルが書かれず、顔は待機のまま変わりません。

そこで、`$CLAUDE_PROJECT_DIR` の部分を、clone したフォルダの絶対パスに置き換えて登録します。スクリプトは写しません。どのリポジトリからも、clone したフォルダの 1 つのスクリプトを呼びます。

### 7-2. 登録する

PowerShell を開き、7-2 の最後まで同じウィンドウで実行します。途中で作る `$json` を、あとの手順で使うためです。

まず、clone したフォルダで、絶対パスに置き換えた設定を用意します。

```powershell
cd <clone した場所>
```

```powershell
$script = "$($PWD.Path.Replace('\', '/'))/hooks/avatar-state.sh"
```

```powershell
$json = (Get-Content hooks\settings.local.example.json -Raw -Encoding UTF8).Replace('$CLAUDE_PROJECT_DIR/hooks/avatar-state.sh', $script)
```

次に、使いたいリポジトリに移動し、設定のファイルが Git の管理から除外されているかを確かめます。絶対パスの入った自分だけの設定を、誤ってコミットしないためです（Git で管理していないフォルダでは、この確かめは要りません）。

```powershell
cd <使いたいリポジトリの場所>
```

```powershell
git check-ignore .claude/settings.local.json
```

**期待する結果**

除外されていれば、パスが 1 行表示されます。

```text
.claude/settings.local.json
```

読み方: 何も表示されないときは、除外されていません。次を実行すると、自分の PC の中だけで除外できます。リポジトリの `.gitignore` は変わりません。

```powershell
Add-Content .git\info\exclude '.claude/settings.local.json'
```

続けて、設定のファイルが既にあるかを確かめます。

```powershell
Test-Path .claude\settings.local.json
```

**`False`（無い）のとき**は、新しく作ります。

```powershell
New-Item -ItemType Directory -Force .claude | Out-Null
```

```powershell
[IO.File]::WriteAllText("$PWD\.claude\settings.local.json", $json)
```

**`True`（ある）のとき**は、バックアップを取ってから、`hooks` の欄を足します。バックアップは、リポジトリごとに `<リポジトリの名前>` を変えます。同じ名前のファイルが既にあるときは、上書きしないよう別の名前にします。

```powershell
Copy-Item .claude\settings.local.json $HOME\<リポジトリの名前>.settings.local.json.bak
```

```powershell
$settings = Get-Content .claude\settings.local.json -Raw -Encoding UTF8 | ConvertFrom-Json
```

```powershell
$settings | Add-Member -NotePropertyName hooks -NotePropertyValue ($json | ConvertFrom-Json).hooks
```

```powershell
[IO.File]::WriteAllText("$PWD\.claude\settings.local.json", ($settings | ConvertTo-Json -Depth 20))
```

赤い文字のエラーが出たら、次の行へ進まずに止めます。`hooks` が既にあるという意味のエラーのときは、最後の行は実行せず、5-3 節と同じやり方で、エディタで手で足します。足す中身は、`$json` と打つと表示されます。

### 7-3. 確かめる

どちらの場合も、書いたコマンドを表示させます。

```powershell
(Get-Content .claude\settings.local.json -Raw -Encoding UTF8 | ConvertFrom-Json).hooks.Stop.hooks.command
```

**期待する結果**

```text
bash "<clone した場所>/hooks/avatar-state.sh" done
```

読み方: `$CLAUDE_PROJECT_DIR` が残らず、clone した場所の絶対パス（`D:/work/agent-state-avatar` のような形）になっていれば、登録できています。前からほかの Stop のフックがあるときは、その行も並びます。

アプリを動かしたまま、そのリポジトリで Claude Code を新しく起動し、頼みごとを 1 つ送ります。

**期待する結果**

アバターが 1 体増え、頼みごとに合わせて顔が変わります。

読み方: 増えないときは、末尾の「うまくいかないとき」を見ます。clone したフォルダを移動したり消したりすると、スクリプトが見つからなくなります。移動したときは、登録したリポジトリの設定のパスも直します。

## 8. 新しい版に更新する

リポジトリに新しい版が出たら、アプリとフックを更新します。更新するものは 3 つあり、入れ替わり方が違います。

| もの | 入れ替わり方 |
|---|---|
| アプリ（`app/`） | `git pull` で新しくなる。依存のパッケージは `npm.cmd ci` で入れ直す |
| フックのスクリプト（`hooks/avatar-state.sh`） | `git pull` で新しくなる。ほかのリポジトリに登録したフックも、clone したフォルダの同じスクリプトを呼ぶので、写し直しは要らない |
| フックの登録（各リポジトリの `.claude\settings.local.json`） | `git pull` では変わらない。登録したリポジトリごとに、8-2 節で入れ替える |

### 8-1. アプリとスクリプトを更新する

先に、アプリを右クリックのメニューの「終了」で閉じ、フックを登録したリポジトリの Claude Code を `/exit` で終えます。動いているアプリのファイルは入れ替えられないことがあり、Claude Code は設定のファイルに許可などを書き足すことがあるためです。

PowerShell で、clone したフォルダを新しい版にします。

```powershell
cd <clone した場所>
```

```powershell
git switch main
```

```powershell
git pull
```

**期待する結果**

新しい版があれば変わったファイルの一覧が、無ければ `Already up to date.` が表示されます（Git の動作の想定で、表示は確かめていません）。

読み方: 「Your local changes ...」というエラーで止まったときは、リポジトリのファイルを自分で変えています。[README](../../README.md) の「動かなくなったとき」の節の説明に従います。

スクリプトは自分の権限で動くので、`hooks/avatar-state.sh` と `hooks/settings.local.example.json` が変わっていたら、開いて読みます。そのあと、依存を入れ直します。

```powershell
cd app
```

```powershell
npm.cmd ci
```

```powershell
cd ..
```

### 8-2. フックの登録を入れ替える

登録の例が前の版から変わっていなければ、この節は飛ばせます。分からないときは、行って構いません。何度行っても、登録は二重になりません。

PowerShell の同じウィンドウで、clone したフォルダから、新しい登録の中身を用意します。7-2 節と同じ 2 行です。

```powershell
$script = "$($PWD.Path.Replace('\', '/'))/hooks/avatar-state.sh"
```

```powershell
$json = (Get-Content hooks\settings.local.example.json -Raw -Encoding UTF8).Replace('$CLAUDE_PROJECT_DIR/hooks/avatar-state.sh', $script)
```

ここからは、**フックを登録したリポジトリごとに**繰り返します。登録した場所の一覧はどこにも残らないので、自分で登録したリポジトリを思い出して行います。clone したフォルダに登録したときは、そこも含めます。移動して、バックアップを取ります。`Test-Path` が `True` なら同じ名前のファイルが既にあるので、上書きしないよう、前のバックアップを別の名前に変えてから取ります。

```powershell
cd <フックを登録したリポジトリの場所>
```

```powershell
Test-Path $HOME\<リポジトリの名前>.settings.local.json.update.bak
```

```powershell
Copy-Item .claude\settings.local.json $HOME\<リポジトリの名前>.settings.local.json.update.bak
```

設定を読み、`avatar-state.sh` を呼ぶ古い登録だけを外して、新しい登録を足します。許可の一覧や、自分で足したほかのフックは残します。このまとまりは、全部を一度に貼って実行します。まだファイルは変わりません。

```powershell
$settings = $null
$settings = Get-Content .claude\settings.local.json -Raw -Encoding UTF8 | ConvertFrom-Json
if (-not $settings.hooks) { $settings | Add-Member -Force -NotePropertyName hooks -NotePropertyValue ([pscustomobject]@{}) }
$new = ($json | ConvertFrom-Json).hooks
$events = @($settings.hooks.PSObject.Properties.Name) + @($new.PSObject.Properties.Name) | Where-Object { $_ } | Select-Object -Unique
foreach ($event_name in $events) {
  $groups = @()
  foreach ($group in @($settings.hooks.$event_name | Where-Object { $_ })) {
    $others = @($group.hooks | Where-Object { $_.command -notlike '*avatar-state.sh*' })
    if ($others.Count -gt 0) { $group.hooks = $others; $groups += $group }
  }
  $groups += @($new.$event_name | Where-Object { $_ })
  $settings.hooks.PSObject.Properties.Remove($event_name)
  if ($groups.Count -gt 0) { $settings.hooks | Add-Member -NotePropertyName $event_name -NotePropertyValue $groups }
}
```

赤い文字のエラーが出たら、次へ進まずに止めます。出なければ、書き戻します。

```powershell
if ($settings) { [IO.File]::WriteAllText("$PWD\.claude\settings.local.json", ($settings | ConvertTo-Json -Depth 20)) }
```

書いた登録を表示させます。

```powershell
(Get-Content .claude\settings.local.json -Raw -Encoding UTF8 | ConvertFrom-Json).hooks.PSObject.Properties.Value.hooks.command | Select-String avatar-state.sh
```

**期待する結果**

`avatar-state.sh` を呼ぶ行が、例にあるイベントの数だけ並びます（この章を書いた時点では 10 行）。

```text
bash "<clone した場所>/hooks/avatar-state.sh" start
（中略）
bash "<clone した場所>/hooks/avatar-state.sh" end
```

読み方: 行の数が例と同じで（`thinking` は 3 つのイベントで使うので、3 行あります）、どの行のパスも clone した場所の絶対パスになっていれば、入れ替えられています。clone したフォルダの登録も、`$CLAUDE_PROJECT_DIR` から絶対パスの形に変わりますが、呼ぶスクリプトは同じです。「うまくいかないとき」の手順でパスを Git Bash の形（`/d/work/...`）に直していたときは、入れ替えた後に、もう一度同じ形に直します。

違うときは、次で元に戻します。

```powershell
Copy-Item $HOME\<リポジトリの名前>.settings.local.json.update.bak .claude\settings.local.json
```

### 8-3. 起動し直して確かめる

更新の前から動いている Claude Code は、プロセスの番号が記録されていないため、終わったかどうかを見分けられません。必ず起動し直します。

clone したフォルダの `app/` で `npm.cmd run start` を実行してアプリを起動し、登録したリポジトリで Claude Code を新しく起動します。頼みごとを 1 つ送り、顔が青（考え中）から緑（完了）に変われば、更新は終わりです。うまくいけば、バックアップは消して構いません。

## 9. フックを外す

試作を使わなくなったら、フックを外します。

- 5-3 で例のファイルを写した（`False` だった）とき: `.claude\settings.local.json` を消します
- 5-3 で足した（`True` だった）とき: `.claude\settings.local.json` から、足した `avatar-state.sh` の項目を消すか、バックアップ（`$HOME\agent-state-avatar.settings.local.json.bak`）で元に戻します。元に戻すときは `Copy-Item $HOME\agent-state-avatar.settings.local.json.bak .claude\settings.local.json` を実行します

7 節でほかのリポジトリにも登録したときは、そのリポジトリの `.claude\settings.local.json` も同じように消すか、元に戻します。clone したフォルダを消すのは、そのあとにします。

消す・戻す前に、ファイルを開いて、フックのほかに残したい項目（試している間に増えた許可など）が無いかを確かめます。

アプリは、右クリックのメニューの「終了」で閉じます。状態のフォルダに残ったファイルは、消して構いません。顔の位置は、Windows がユーザーごとに用意するアプリの設定のフォルダ（Roaming）の下の、`agent-state-avatar\window-state.json` に保存されています。使わなくなったら、この `agent-state-avatar` フォルダも消して構いません（場所は Electron の既定の動作からの想定で、確かめていません）。

## うまくいかないとき

- **6-1 で眠った顔のまま**: 次の順に確かめます。
  1. `/hooks` の一覧に `avatar-state.sh` が無い: 5-3 の JSON の確かめをもう一度行い、Claude Code を起動し直します。Claude Code を、clone したフォルダではない場所で起動していないかも確かめます
  2. 一覧にはあるのに、6-5 の `ls -a` でファイルが無い: `$CLAUDE_PROJECT_DIR` がスクリプトの場所を指せていないおそれがあります。`.claude\settings.local.json` の各コマンドの `$CLAUDE_PROJECT_DIR/hooks/avatar-state.sh` を、Git Bash の形の絶対パス（例: `/d/work/agent-state-avatar/hooks/avatar-state.sh`）に書き換えて試します。公式のガイドは、フックの動きを調べるためにデバッグの記録を残す方法も案内しています [2]（「Check what a hook did」の節）
  3. ファイルはあるのに顔が変わらない: フックとアプリが別のフォルダを見ています。4 節に戻ります
- **キャラクターは出るのに、待機のまま変わらない**: 右クリックのメニューの起動した時刻で、見ているアバターが、頼みごとをした Claude Code のものかを確かめます。合っているときは、`/hooks` の一覧に、SessionStart のほかのイベントも並んでいるかを確かめます
- **アバターが、動かしている Claude Code の数より多い**: この仕組みを入れる前から動いている Claude Code や、`claude.exe` 以外の名前で動く Claude Code は、終わったかどうかを見分けられず、最大 12 時間残ることがあります。更新した後は、Claude Code を起動し直します。自動で動く `claude -p` などの分が、一時的に増えることもあります
- **起動した Claude Code のアバターが増えず、別のアバターの顔が変わる**: `claude.exe` 以外の名前で動く Claude Code を、別の Claude Code の中から起動すると、外側のものとして扱われるおそれがあります（コードからの想定で、確かめていません）
- **`npm` が「スクリプトの実行が無効になっているため」という意味のエラーで止まる**: `npm` の代わりに `npm.cmd` と打ちます（2-1 節）
- **PowerShell で `bash hooks/test/test-avatar-state.sh` が失敗する**: PowerShell の `bash` は、WSL の bash のことがあります。Git Bash の端末で実行します
- **顔が見えない**: 画面が複数あるときは、メインのディスプレイの右下に出ます。保存した位置が画面の外になったときは、既定の位置に戻ります
- **顔の円の外側の四隅をクリックしても、後ろのウィンドウに届かない**: 当たり判定を絞る CSS（`app/renderer/style.css` の `#hit` の `clip-path`）が効いていません（2026-12-20 に確かめた PC では効きました）。効かないときは四隅も顔の一部としてクリックを受け取りますが、ドラッグと右クリックのメニューは同じように使えます

## 出典

| 番号 | 出典 | URL |
|---|---|---|
| [1] | Claude Code Docs「Hooks reference」 | https://code.claude.com/docs/en/hooks |
| [2] | Claude Code Docs のフックのガイド（hooks-guide。「Set up your first hook」「Configure hook location」「Check what a hook did」の節） | https://code.claude.com/docs/en/hooks-guide |
| 内部 | このリポジトリの `docs/tech_selection.md`（1-5 節・1-5-2 節）。[1] を取得して整理した調査の記録 | （リポジトリ内） |

文章は自分の言葉による要約で、公式の文書の逐語の転載ではありません。
