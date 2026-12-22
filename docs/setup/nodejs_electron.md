# Node.js と Electron の準備（Windows）

> 位置づけ: 試作の段階 1（状態ごとの静止画の切り替え）のための、環境準備の章の下書きです。のちに教科書の本文へ統合します。対象の OS は Windows です。この章の手順では WSL を使いません。Electron の公式チュートリアルが、Windows では WSL を使わないよう注意しているためです [1]。
>
> 期待する結果の出どころ: この章の「期待する結果」は、公式の文書の記述（出典の番号を添えています）から想定した内容です。実機で確かめた表示ではないので、実機の表示が違うときは実機を優先してください。

## 0. 学習目標と完了条件

この章を終えると、次の状態になります。このリポジトリを clone して使う人は、1・2 節だけを行うので、1 だけを満たせば完了です。

1. Node.js 26（LTS）が入り、PowerShell で `node -v` と `npm.cmd -v` が動く
2. リポジトリの `app/` フォルダに、Electron を依存として持つプロジェクトができている
3. `npm.cmd run start` で Electron が動き、端末に文が表示される

## 1. 前提の確認: Git for Windows

後の章で使うフックのスクリプトは bash で書き、Windows では Git for Windows に含まれる Git Bash で動かします。そのため、Git for Windows が入っていることを先に確かめます。PowerShell で次を実行します。

```powershell
git --version
```

**期待する結果**

バージョンを示す行が1行表示されます（Git の動作。この章の出典には書かれていません）。

```text
（git のバージョンを示す1行）
```

読み方: エラーではなくバージョンの行が出れば、Git が使えます。コマンドが見つからないと言われたら、Git for Windows を公式サイト（https://git-scm.com/ ）から入れてから、先へ進みます。

## 2. Node.js 26 の導入

この章では、Node.js 26（LTS）を使います。Electron の公式は、最新の LTS を勧めています [2]。2026-12-13 時点で、最新の LTS は v26.15.0 です [3]。

> **注意: 版の選択を確かめてから `.msi` を選んでください。** ダウンロードのページは、最初は最新の LTS を表示します [3]。ページを開いた時期によっては、最新の LTS が 26 より新しい版になっているかもしれません。この章は 26 を前提に書いているので（新しい版では、手順の画面や表示が変わることがあります）、表示された版が `v26.` で始まることを確かめてから、インストーラを選びます。

1. https://nodejs.org/en/download を開き、版の一覧で **v26 の LTS** が選ばれていることを確かめます [3]。
2. Windows 用のインストーラ（`.msi`）を選びます。同じページが、PC 全体に入れるときは `.msi` を使うよう書いています [3]。x64 の PC 用のファイル名は `node-v26.15.0-x64.msi` です [5]。
3. インストーラを実行する前に、ダウンロードしたファイルが公式のものと同じかを確かめます（下の「インストーラの確かめ方」）。
4. インストーラの画面は、既定のまま進めます。

   > **注意: ネイティブモジュール用の追加ツールの選択肢には、チェックを入れないでください。** インストーラには、必要なツールを自動で入れるかを尋ねる選択肢があります。チェックを入れると、Chocolatey（Windows 用のパッケージ管理の道具）、Python、Visual Studio Build Tools と Windows の更新が入ります。必要な空き容量は約 7 GiB です。これは、Node.js のリポジトリにある同じ名前のスクリプトの表示によります [7]（選択肢がこのスクリプトを実行することと、インストーラに入っている版が同じであることは、公式の文書では確かめていません）。これらは、C/C++ で書かれた npm のパッケージ（ネイティブモジュール）をビルドするための道具です [7][8]。この教科書の必須の章では、ネイティブモジュールをビルドしないので要りません。さらに、Visual Studio Build Tools を使うには、原則として Visual Studio のライセンスが要ります。無料の Community は、大きな組織では使える場面が限られます [9]。

5. 導入が終わったら、**新しい** PowerShell のウィンドウを開き、次を実行します。

```powershell
node -v
```

```powershell
npm.cmd -v
```

**期待する結果**

どちらも、入っているバージョンが表示されます [2]。`node -v` の表示は `v26.` で始まります。

```text
v26.（以下、版の番号）
（npm のバージョン）
```

読み方: `node -v` が `v26.` で始まれば、版が合っています。`v24.` など別の版が出たときは、ダウンロードのページで選んだ版が違っていました。この章を書いた時点の Electron（45.7.0）の `package.json` が求める Node.js は 22.12.0 以上なので、その版でも進められる見込みですが、この章が前提にしているのは 26 です。Electron が求める版は、4 節で入れたあとに `app/node_modules/electron/package.json` の `engines` の欄で確かめられます。

この教科書では、PowerShell で `npm` の代わりに `npm.cmd` と打ちます。PowerShell で `npm` と打つと `npm.ps1` というスクリプトが選ばれ、スクリプトの実行を制限している PC（実行ポリシーの設定）では、エラーで止まるためです。`npm.cmd` は、Node.js と一緒に入る同じ働きのバッチファイルで、この制限を受けません。実行ポリシーを緩める必要はありません（実機で見た動作で、この章の出典には書かれていません）。

### インストーラの確かめ方

インターネットから入れる実行ファイルは、途中で壊れたり差し替えられたりしていないかを、実行の前に確かめます。Node.js は、版ごとのダウンロードのフォルダに、ファイルごとの SHA-256 の値の一覧 `SHASUMS256.txt` を置いています [5]。

1. https://nodejs.org/dist/v26.15.0/SHASUMS256.txt をブラウザで開き、`node-v26.15.0-x64.msi` の行の値（行の先頭の 64 文字）を控えます。
2. PowerShell で、ダウンロードしたファイルの SHA-256 の値を計算します。`Get-FileHash` は、既定で SHA256 を使います [6]。

```powershell
Get-FileHash <ダウンロードしたフォルダ>\node-v26.15.0-x64.msi
```

**期待する結果**

`Algorithm` の欄が `SHA256` で、`Hash` の欄に 64 文字の値が表示されます [6]。

読み方: `Hash` の値が、1 で控えた値と一致すれば、公式のフォルダの一覧と同じファイルです。`Get-FileHash` は英字を大文字で、一覧は小文字で表すことがありますが、大文字と小文字の違いは同じ値として比べます（表記の違いは実機の想定で、出典には書かれていません）。一致しなければ、インストーラを実行せず、ダウンロードし直します。

この確かめ方は、一覧のファイル自体を公式のサイトから得ていることを前提にしています。より強い確かめ方として、公式の README は、一覧に付いたリリースの担当者の署名を `gpgv` で確かめる手順を示しています。ただし、Windows 用のコマンドは書かれていません [4]。

## 3. プロジェクトの作成

> **注意: このリポジトリを clone したときは、3〜6 節を clone したフォルダで行わないでください。** clone したリポジトリには、作り終えた `app/` が既に入っています。3〜6 節は、そのプロジェクトがどう作られたかを示す流れです。clone したフォルダで行うと、`package.json`・`package-lock.json` が書き換わり、6 節で `app/main.js` を 1 行の文で上書きしてしまいます。clone したときは、3〜6 節を読むだけにするか、clone したフォルダの外の空のフォルダで試し（そのときは、以下の `<clone した場所>` を、そのフォルダに読み替えます）、次の章「[段階 1 の試作を動かす（Windows）](run_prototype.md)」の 2 節へ進みます。

Electron のコードは、文書と分けて、リポジトリの `app/` フォルダに置きます。clone したフォルダに移動し、`app/` を作ってプロジェクトを初期化します。

```powershell
cd <clone した場所>
```

```powershell
mkdir app
```

```powershell
cd app
```

```powershell
npm.cmd init
```

`npm.cmd init` は、質問に答えて `package.json` を作ります。公式のチュートリアルに沿って、次のように答えます [1]。

| 質問 | 答え |
|---|---|
| entry point | `main.js` |
| author | 空のまま、または公開してよいハンドル名 |
| description | 何でもよい（後でパッケージングするときに要る [1]） |
| license | `MIT`（このプロジェクトのコードのライセンス） |

それ以外は、既定のままで構いません。

注意: `package.json` は公開するリポジトリに入ります。author に本名やメールアドレスを入れないでください。

**期待する結果**

`app/` に `package.json` ができます [1]。質問の最後に内容の確認が出たら、承認して進めます（npm の動作。公式のチュートリアルには書かれていません）。

## 4. Electron の導入

`app/` で次を実行します [1]。

```powershell
npm.cmd install electron --save-dev
```

**期待する結果**

`package.json` の `devDependencies` に `electron` が加わります [1]。あわせて `node_modules/` と `package-lock.json` ができます（npm の動作。公式のチュートリアルには書かれていません）。

読み方: `node_modules/` は `.gitignore` で除外されているので、コミットされません。`package.json` と `package-lock.json` は追跡します。

導入に失敗したとき（プロキシの環境など）は、公式のチュートリアルが案内している Advanced Installation のページを見てください [1]（ページの URL は、この章では確かめていません）。

## 5. 起動のコマンドの登録

`package.json` の `scripts` に、`start` を足します [1]。

```json
"scripts": {
  "start": "electron ."
}
```

`npm.cmd init` が作った `test` などの項目が既にあるときは、それを残したまま `start` の行を足します。

## 6. Electron が動くことの確認

ウィンドウは開きません。`app/main.js` を作り、次の1行だけを書きます [1]。

```js
console.log('Hello from Electron 👋')
```

`app/` で次を実行します。

```powershell
npm.cmd run start
```

**期待する結果**

端末に次の文が表示されます [1]。

```text
Hello from Electron 👋
```

読み方: この文が出れば、Node.js・npm・Electron がつながっています。コマンドが戻ってこないときは、Ctrl+C で止めます。

この `main.js` は、試作の段階 1 で、顔を表示するアプリの本体に置き換えます。置き換えたあとのアプリを動かす手順は、次の章「[段階 1 の試作を動かす（Windows）](run_prototype.md)」にあります。

## うまくいかないとき

- `npm` が「スクリプトの実行が無効になっているため」という意味のエラーで止まる: `npm.cmd` と打ちます（2 節）。
- `node` や `npm.cmd` が見つからないと言われる: 導入の前から開いていた PowerShell を閉じ、新しい PowerShell を開いて、もう一度 `node -v` を実行します。
- `npm.cmd install electron --save-dev` が失敗する: 4 節の最後の案内（Advanced Installation）を見ます。
- 追加ツールの選択肢にチェックを入れてしまった: 下の「追加ツールを取り除く」を見ます。

### 追加ツールを取り除く

2 節の手順 4 の追加ツールの選択肢にチェックを入れると、Chocolatey・Python・Visual Studio Build Tools と Windows の更新が入ります [7]。この教科書の必須の章では使わないので、取り除いて構いません。残しても必須の章の手順は進められます。ただし、Python は PATH に加わるので、素の `python` で呼ばれる Python や、`py`（Python のランチャー）が版の指定なしで選ぶ Python が変わることがあります（実機で見た例で、この章の出典には書かれていません）。

取り除く前に、本当にこのとき入ったものかを確かめます。前から使っていた Python や Chocolatey まで消さないためです。Chocolatey が入っていれば、次のコマンドで、Chocolatey が入れたものの一覧が表示されます。

```powershell
choco list
```

**期待する結果**

`python`・`visualstudio2026-workload-vctools` の行が表示されます（追加ツールのスクリプトが入れるもの [7] からの想定で、表示の形は出典に書かれていません）。依存として、別の名前のパッケージの行も表示されることがあります。

読み方: この一覧にある Python と Build Tools が、追加ツールで入ったものです。前から Chocolatey を使っていた場合は、ほかの行も表示されます。そのときは、下の 3 の Chocolatey そのものの削除は行わないでください。

順番は、1・2 でソフトを先に消し、3 で Chocolatey を消します。`choco uninstall` は、Chocolatey の記録を消すだけで、ソフト本体を消さない場合があるためです [11]。

1. **Visual Studio Build Tools**: スタートメニューから Visual Studio Installer を開きます。一覧の「Visual Studio Build Tools 2026」の「その他」を押し、「アンインストール」を選びます [10]。ほかの Visual Studio（Community など）も入っている場合は、Visual Studio Installer そのものは消さないでください。ほかの Visual Studio の更新や変更に使うためです。
2. **Python**: 「設定」→「アプリ」→「インストールされているアプリ」で、追加ツールで入った版の Python（`choco list` に出た版）をアンインストールします（Windows の操作。この章の出典には書かれていません）。
3. **Chocolatey**: Chocolatey の公式のページ「Uninstalling Chocolatey」の手順に従います [11]。そのページは、おおむね次の 3 つを示しています。
   - Chocolatey のフォルダを削除する。場所は、環境変数 `ChocolateyInstall` の値です
   - 環境変数 `ChocolateyInstall`・`ChocolateyToolsLocation`・`ChocolateyLastPathUpdate` を削除する
   - 環境変数 `PATH` から、Chocolatey の `bin` フォルダの項目を外す

   環境変数は、3 つのうち一部（たとえば `ChocolateyInstall` だけ）しか見つからないことがあります（実機で見た例で、この章の出典には書かれていません）。見つかったものだけを削除すれば足ります。環境変数は、ユーザーの環境変数とシステムの環境変数の両方を見てください。

   公式のページは、この作業がとても破壊的だと警告しています。実行する前に、必ず公式のページの原文を読んでください。

Windows の更新のほか、.NET Framework・Visual C++ の再頒布可能パッケージ（ランタイム）も一緒に入ることがあります（.NET とランタイムは実機で見た例で、この章の出典には書かれていません）。ほかのソフトも使うことがあるので、残しておくほうが安全です。

最後に、**新しい** PowerShell のウィンドウを開き、次を実行します。

```powershell
py -0p
```

```powershell
choco --version
```

**期待する結果**

`py -0p` の一覧に、取り除いた版の Python が出なくなります。`choco --version` は、コマンドが見つからないというエラーになります（Windows と Python のランチャーの動作の想定で、この章の出典には書かれていません）。

読み方: `py` そのものが見つからなくなったときは、Python のランチャーも一緒に消えています。追加ツールで入った Python がランチャーを置き換えていた場合に起こりえます（この点は確かめていません）。そのときは、前から使っていた版の Python のインストーラを開き、「Modify」でランチャー（py launcher）を選び直して入れ直します（この対処の手順も、この章では確かめていません）。

アンインストールしたあとも、追加ツールで入った Python のフォルダ（`C:\Python315` のような、`C:\Python` に版の番号が付いた名前）と、レジストリの登録（`HKEY_LOCAL_MACHINE\Software\Python\PythonCore` の下の、同じ版の番号のキー）が残ることがあります（実機で見た例で、この章の出典には書かれていません）。実機の例では、フォルダには `Doc` と `Lib` だけが残っていて、その版は `py -0p` の一覧に出ず、Python の呼び先は変わりませんでした。片付けるときは、そのフォルダとキーを削除します。実機の例では、どちらの削除にも管理者の権限が要りました。

- キーの版の番号が、取り除いた Python の版と同じかを確かめてから削除してください。ほかの版のキーは、前から使っている Python の登録です
- キーを削除する前に、レジストリ エディターでそのキーを右クリックし、「エクスポート」でバックアップを取ってください（Windows の操作。この章の出典には書かれていません）
- フォルダは、キーの中の値（`PythonPath` など）が指すフォルダと同じかを確かめてから削除してください。前から同じ形の名前のフォルダに Python を入れていた場合に、誤って消さないためです

## 出典

| 番号 | 出典 | URL |
|---|---|---|
| [1] | Electron Docs「Building your First App」 | https://www.electronjs.org/docs/latest/tutorial/tutorial-first-app |
| [2] | Electron Docs「Prerequisites」 | https://www.electronjs.org/docs/latest/tutorial/tutorial-prerequisites |
| [3] | Node.js「Download Node.js」 | https://nodejs.org/en/download |
| [4] | GitHub「nodejs/node」README（Verifying binaries の節） | https://github.com/nodejs/node/blob/main/README.md |
| [5] | Node.js のダウンロードのフォルダ（v26.15.0） | https://nodejs.org/dist/v26.15.0/ |
| [6] | Microsoft Learn「Get-FileHash」 | https://learn.microsoft.com/en-us/powershell/module/microsoft.powershell.utility/get-filehash |
| [7] | GitHub「nodejs/node」`tools/msvs/install_tools/install_tools.bat`（追加ツールを入れるスクリプト） | https://github.com/nodejs/node/blob/main/tools/msvs/install_tools/install_tools.bat |
| [8] | GitHub「nodejs/node-gyp」README（On Windows の節） | https://github.com/nodejs/node-gyp/blob/main/README.md |
| [9] | Microsoft「Microsoft Diagnostic and Build Tools for Visual Studio 2026」ライセンス条文と「Visual Studio Community」の製品のページ | https://visualstudio.microsoft.com/vs2026-ga-diagnostic-buildtools/ ・ https://visualstudio.microsoft.com/vs/community/ |
| [10] | Microsoft Learn「Uninstall or remove Visual Studio」 | https://learn.microsoft.com/en-us/visualstudio/install/uninstall-visual-studio |
| [11] | Chocolatey Docs「Uninstalling Chocolatey」と「Uninstall Command」 | https://docs.chocolatey.org/en-us/choco/uninstallation ・ https://docs.chocolatey.org/en-us/choco/commands/uninstall |
| 内部 | このリポジトリの `docs/tech_selection.md`（5-7 節・5-8 節と出典の表）。上の出典を取得して整理した調査の記録 | （リポジトリ内） |

文章は自分の言葉による要約で、公式の文書の逐語の転載ではありません。
