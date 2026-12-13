# Node.js と Electron の準備（Windows）

> 位置づけ: 試作の段階 1（状態ごとの静止画の切り替え）のための、環境準備の章の下書きです。のちに教科書の本文へ統合します。対象の OS は Windows です。この章の手順では WSL を使いません。Electron の公式チュートリアルが、Windows では WSL を使わないよう注意しているためです [1]。
>
> 期待する結果の出どころ: この章の「期待する結果」は、公式の文書の記述（出典の番号を添えています）から想定した内容です。実機で確かめた表示ではないので、実機の表示が違うときは実機を優先してください。

## 0. 学習目標と完了条件

この章を終えると、次の状態になります。

1. Node.js 24（LTS）が入り、PowerShell で `node -v` と `npm -v` が動く
2. リポジトリの `app/` フォルダに、Electron を依存として持つプロジェクトができている
3. `npm run start` で Electron が動き、端末に文が表示される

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

読み方: エラーではなくバージョンの行が出れば、Git が使えます。コマンドが見つからないと言われたら、Git for Windows を入れてから先へ進みます。

## 2. Node.js 24 の導入

1. https://nodejs.org/en/download を開き、バージョンは v24 の LTS を選びます。2026-12-13 時点で、24 系の最新は v24.24.0 です [3]。
2. Windows 用のインストーラ（`.msi`）を選びます。同じページが、PC 全体に入れるときは `.msi` を使うよう書いています [3]。x64 の PC 用のファイル名は `node-v24.24.0-x64.msi` です [5]。
3. インストーラを実行する前に、ダウンロードしたファイルが公式のものと同じかを確かめます（下の「インストーラの確かめ方」）。
4. インストーラの画面は、既定のまま進めます。ネイティブモジュール用の追加ツールを入れるかを尋ねる選択肢が出たら、チェックを外したままにします。段階 1 では、ネイティブモジュールをビルドしないためです。なお、この選択肢の内容そのものは、公式の文書では確かめていません。
5. 導入が終わったら、**新しい** PowerShell のウィンドウを開き、次を実行します。

```powershell
node -v
```

```powershell
npm -v
```

**期待する結果**

どちらも、入っているバージョンが表示されます [2]。`node -v` の表示は `v24.` で始まります。

```text
v24.（以下、版の番号）
（npm のバージョン）
```

読み方: `node -v` が `v24.` で始まれば、版が合っています。

### インストーラの確かめ方

インターネットから入れる実行ファイルは、途中で壊れたり差し替えられたりしていないかを、実行の前に確かめます。Node.js は、版ごとのダウンロードのフォルダに、ファイルごとの SHA-256 の値の一覧 `SHASUMS256.txt` を置いています [5]。

1. https://nodejs.org/dist/v24.24.0/SHASUMS256.txt をブラウザで開き、`node-v24.24.0-x64.msi` の行の値（行の先頭の 64 文字）を控えます。
2. PowerShell で、ダウンロードしたファイルの SHA-256 の値を計算します。`Get-FileHash` は、既定で SHA256 を使います [6]。

```powershell
Get-FileHash <ダウンロードしたフォルダ>\node-v24.24.0-x64.msi
```

**期待する結果**

`Algorithm` の欄が `SHA256` で、`Hash` の欄に 64 文字の値が表示されます [6]。

読み方: `Hash` の値が、1 で控えた値と一致すれば、公式のフォルダの一覧と同じファイルです。`Get-FileHash` は英字を大文字で、一覧は小文字で表すことがありますが、大文字と小文字の違いは同じ値として比べます（表記の違いは実機の想定で、出典には書かれていません）。一致しなければ、インストーラを実行せず、ダウンロードし直します。

この確かめ方は、一覧のファイル自体を公式のサイトから得ていることを前提にしています。より強い確かめ方として、公式の README は、一覧に付いたリリースの担当者の署名を `gpgv` で確かめる手順を示しています。ただし、Windows 用のコマンドは書かれていません [4]。

## 3. プロジェクトの作成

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
npm init
```

`npm init` は、質問に答えて `package.json` を作ります。公式のチュートリアルに沿って、次のように答えます [1]。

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
npm install electron --save-dev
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

`npm init` が作った `test` などの項目が既にあるときは、それを残したまま `start` の行を足します。

## 6. Electron が動くことの確認

ウィンドウは開きません。`app/main.js` を作り、次の1行だけを書きます [1]。

```js
console.log('Hello from Electron 👋')
```

`app/` で次を実行します。

```powershell
npm run start
```

**期待する結果**

端末に次の文が表示されます [1]。

```text
Hello from Electron 👋
```

読み方: この文が出れば、Node.js・npm・Electron がつながっています。コマンドが戻ってこないときは、Ctrl+C で止めます。

この `main.js` は、次の章で置き換えます。

## うまくいかないとき

- `node` や `npm` が見つからないと言われる: 導入の前から開いていた PowerShell を閉じ、新しい PowerShell を開いて、もう一度 `node -v` を実行します。
- `npm install electron --save-dev` が失敗する: 4 節の最後の案内（Advanced Installation）を見ます。

## 出典

| 番号 | 出典 | URL |
|---|---|---|
| [1] | Electron Docs「Building your First App」 | https://www.electronjs.org/docs/latest/tutorial/tutorial-first-app |
| [2] | Electron Docs「Prerequisites」 | https://www.electronjs.org/docs/latest/tutorial/tutorial-prerequisites |
| [3] | Node.js「Download Node.js」 | https://nodejs.org/en/download |
| [4] | GitHub「nodejs/node」README（Verifying binaries の節） | https://github.com/nodejs/node/blob/main/README.md |
| [5] | Node.js のダウンロードのフォルダ（v24.24.0） | https://nodejs.org/dist/v24.24.0/ |
| [6] | Microsoft Learn「Get-FileHash」 | https://learn.microsoft.com/en-us/powershell/module/microsoft.powershell.utility/get-filehash |
| 内部 | このリポジトリの `docs/tech_selection.md`（5-7 節と出典の表）。上の 6 つを取得して整理した調査の記録 | （リポジトリ内） |

文章は自分の言葉による要約で、公式の文書の逐語の転載ではありません。
