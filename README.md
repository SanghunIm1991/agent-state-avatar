# agent-state-avatar

Claude Code の状態（考え中・ツールの実行中・判断待ち・完了など）に合わせて顔が変わる、デスクトップ常駐のアバターを作る個人のプロジェクトです。作ったアバターと、作り方の手順書を公開します。

## 想定する使い方

Claude Code に作業を任せて、CLI から目を離している人のためのアプリです。デスクトップのアバターを見て、作業が進んでいるか、終わったか、自分の判断を待っているかを知ります。

CLI の前に張り付いて使う人には向きません。たとえば、判断待ちの顔は、承認を求める画面が出てから約 6 秒、キーを打たない時間が続いたあとに出ます。それより先に返答すると、判断待ちの顔が遅れて出て、しばらく残ることがあります。

## 非公式のプロジェクトです

このプロジェクトは、Anthropic が作ったものでも、認めたものでもない、非公式の個人のプロジェクトです。Claude Code は Anthropic の製品です。Anthropic・Claude のロゴや公式のキャラクターは使っていません。顔のデザインはオリジナルです。顔の絵とコードは、Claude Code を使って作りました。

## 今の段階

段階 1（状態ごとの静止画の切り替え）の試作です。顔は、次の 6 つの状態で切り替わります。

| 状態 | 意味 |
| --- | --- |
| idle | 待機 |
| thinking | 考え中 |
| tool | ツールの実行中 |
| waiting | 判断待ち |
| done | 完了 |
| failed | 失敗 |

確かめている OS は Windows だけです。アプリとフックには自動テストがあります。実機で確かめた範囲と、まだ確かめていないことは、[docs/setup/run_prototype.md](docs/setup/run_prototype.md) の冒頭にまとめています。動いている Claude Code ごとに、アバターが 1 体ずつ出ます。キャラクターは、ねこ・うさぎ・くま・ロボットの 4 体で、5 つめからは共通の黒子になります。段階 2 以降（2D の動き・3D・音声・動作）は、これからの発展として考えている段階です（`docs/idea_origin.md`）。

## 安全の方針

- アプリが受け取るのは、状態と、動いているかの確認に要るプロセスの番号・開始時刻だけです。`hooks/avatar-state.sh` は、フックの入力の全体を受け取りますが、取り出すのは `session_id`（と、開始のときの `source`）だけです。応答を終えたときは、裏に残っている作業の種類にサブエージェントがあるかだけを調べ、その結果は顔の状態にだけ使います。セッションを始めたときは、Claude Code が動いているかを確かめるために、そのプロセスの番号と開始時刻を調べます。ファイルに書くのは、セッションの ID・状態・時刻・再開の印と、プロセスの番号・開始時刻だけで、プロンプトやコマンドの中身は記録も出力もしません
- clone しただけでスクリプトが動く設定は入れていません。共有の `.claude/settings.json` にフックは登録していません。手順を読んで、自分の `.claude/settings.local.json` に自分で登録します（[hooks/README.md](hooks/README.md)）

## 始め方

前提: Windows の PC に Claude Code が入っていて、使えること。Git for Windows（Git Bash）と Node.js は、1 の手順で準備します。macOS・Linux では確かめていません。

次の順に読み、手順に従います。

1. [docs/setup/nodejs_electron.md](docs/setup/nodejs_electron.md) の 1・2 節: Git for Windows の確認と、Node.js の導入（Windows）。3〜6 節は、アプリを一から作る流れの説明です。clone したフォルダでは行わないでください
2. このリポジトリを clone します。GitHub のこのリポジトリのページで「Code」ボタンを押すと出る URL をコピーし、`git clone <コピーした URL>` を実行します
3. [docs/setup/run_prototype.md](docs/setup/run_prototype.md): 段階 1 の試作を動かす（Windows）。ほかのリポジトリでの Claude Code の状態も顔に出したいときは、6 節まで終えてから、7 節の手順で登録します（登録の例の JSON を写すだけでは動きません）

新しい版に更新するときは、[docs/setup/run_prototype.md](docs/setup/run_prototype.md) の 8 節の手順で、フックの登録も入れ替えます。

手順書は、どちらも下書きの章で、のちに、作り方を順に学べる手順書（教科書）の本文へまとめる予定です。

### 動かなくなったとき: 動作を確かめた版に戻す

`main` は開発中の版で、改良の途中で一時的に動かないことがあります。動作を確かめた版には、タグ（`v0.1.0` のような名前）を付けます。確かめた範囲は、その版の [docs/setup/run_prototype.md](docs/setup/run_prototype.md) の冒頭に書いています。次の手順で、その版に切り替えられます。

1. アプリを、右クリックのメニューの「終了」で閉じます
2. clone したフォルダで、PowerShell から次を実行し、タグの一覧を見ます。上にあるものほど新しい版です。何も表示されないときは、まだタグを付けた版がありません

   ```powershell
   git fetch --tags
   git tag --sort=-creatordate
   ```

3. 一覧から選んだ版に切り替えて、依存を入れ直し、アプリを起動します

   ```powershell
   git switch --detach <タグの名前>
   cd app
   npm.cmd ci
   npm.cmd run start
   ```

最新の版に戻すときは、アプリを閉じ、clone したフォルダで次を実行します。

```powershell
git switch main
git pull
cd app
npm.cmd ci
npm.cmd run start
```

- リポジトリのファイルを自分で変えていると、`git switch` が「Your local changes ...」というエラーで止まることがあります。残したい変更は、そのファイルを別の場所に写しておきます。そのあと `git restore <ファイルの名前>` を実行すると、変更が消えて元に戻り、切り替えられるようになります
- フックの登録（`.claude/settings.local.json`）は、版を切り替えてもそのまま残ります。登録の例（`hooks/settings.local.example.json`）の中身が版によって違うときは、切り替えた版の例に合わせて登録し直してください（同じ文書の 8-2 節のコマンドで入れ替えられます。古い版の手順書に 8-2 節が無いときは、`main` の版のものを使います）
- タグは最新の 2 つを残し、それより古いものは消します。以前に取得したタグは、手元の一覧に残ることがあります

## 使う人が触れるもの・触れなくてよいもの

このリポジトリには、アプリを使うためのものと、作る過程の研究の記録が、一緒に入っています。使うだけなら、次の「使う人向け」だけで足ります。

### 使う人向け

| もの | 使い方 |
| --- | --- |
| [docs/setup/nodejs_electron.md](docs/setup/nodejs_electron.md) | 1・2 節を読む。Git for Windows の確認と、Node.js の導入（Windows） |
| [docs/setup/run_prototype.md](docs/setup/run_prototype.md) | 読む。起動・フックの登録・動作の確認・更新・外し方（Windows） |
| [hooks/README.md](hooks/README.md) | 読む。フックのスクリプトと登録の説明 |
| `hooks/settings.local.example.json` | 写す。フックの登録の例（自動では読まれない） |
| `.claude/settings.local.json` | 自分で作る・変える。手順に従ってフックを登録する、自分だけの設定（リポジトリには入っていない） |
| `app/`・`hooks/avatar-state.sh` | 動かす。中身を変える必要はない（登録の前に、`avatar-state.sh` の中身を読むことを勧めます） |

次の 2 つは、使う人が変える必要はありませんが、このフォルダで Claude Code を使うと読み込まれ、Claude の動きに影響します。先に中身を読んでください。

- `.claude/settings.json`: 履歴の書き換え・ブランチやファイルの消去などの git の操作と、リモートの URL や Git の設定の一覧の表示を、Claude に拒否させる設定
- `CLAUDE.md`: このプロジェクトを開発するときの、Claude への決まり

### 研究用（使うだけなら、読む必要も変える必要もない）

技術を選んだ経緯や判断の記録です。作り方や、決めた理由を知りたい人のために公開しています。

| 文書 | 内容 |
| --- | --- |
| [docs/idea_origin.md](docs/idea_origin.md) | 元のアイデア（Claude Code の状態に合わせて見た目が変わるアバター） |
| [docs/tech_selection.md](docs/tech_selection.md) | 技術選定の調査（主に公式ドキュメントの一次情報による。例外は本文に注記） |
| [docs/tool_guide.md](docs/tool_guide.md) | 技術・ツールの説明と公式サイト |
| [docs/tool_map.html](docs/tool_map.html) | アバターを作る道具の地図（ブラウザで開く 1 枚のページ） |
| [docs/architecture_options.md](docs/architecture_options.md) | 全体の構成案（Electron 版と Tauri 版）と、決めたこと |
| [docs/provisional_values.md](docs/provisional_values.md) | 試作で仮に決めた値の一覧 |
| [docs/qa_log.md](docs/qa_log.md) | 判断の記録（QA表） |

## フォルダ構成

```text
app/                  [使う人向け] Electron のアプリ
  main.js, preload.js   Electron の main プロセスと、画面への窓口
  src/                  設定、状態のファイルの読み取りと、状態の解釈
  renderer/             画面（faces/ にキャラクターと状態ごとの顔の SVG）
  tools/                顔の SVG を作る生成スクリプト
  test/                 自動テスト
hooks/                [使う人向け] Claude Code のフックから呼ぶスクリプトと登録の例
  avatar-state.sh       状態をファイルに書くスクリプト
  settings.local.example.json  登録の例（自動では読まれない）
  test/                 スクリプトのテスト
docs/
  setup/              [使う人向け] 手順書
  images/               図と、図を作る生成スクリプト（手順書の図と、研究用の図）
  そのほかの文書        [研究用] 調査・構成案・判断の記録
.claude/settings.json [開発用] Claude に拒否させる git の操作
CLAUDE.md             [開発用] このプロジェクトでの作業の決まり
```

## ライセンス

- **MIT**（[LICENSE](LICENSE)）: `app/` の全部（顔の SVG を含む）、`hooks/` のスクリプトと設定の例（`*.sh`・`*.json`）、`docs/images/*_gen.py`
- **CC BY 4.0**（[LICENSE-docs](LICENSE-docs)）: `README.md`・`CLAUDE.md`・`hooks/README.md`・`docs/` 以下の Markdown（`docs/setup/` を含む）、`docs/tool_map.html`、`docs/images/*.svg`（図）
- 上に挙げていないファイル（`.gitignore`・`.gitattributes`・`.claude/settings.json` の設定ファイル）も MIT です（[LICENSE-docs](LICENSE-docs) の注記と同じ扱い）
- npm で入れる Electron などの依存は、このリポジトリに含めていません。それぞれのライセンスに従います
