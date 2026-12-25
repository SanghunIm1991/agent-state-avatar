'use strict';
// 全キャラクターの絵と、当たり判定の形（赤い半透明）を並べた確認用のページを local/face-sheet.html に作る。
// 使い方: node app/tools/face-sheet.js のあと、できたページをブラウザで開く。
// 見る点: 絵の欠け・重なり、明るい背景と暗い背景での見やすさ、赤い部分が絵の全体を覆っているか。

const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { CHARACTERS, EXTRA } = require('../src/avatar-logic');
const { STATES } = require('../src/state-logic');

const renderer = path.join(__dirname, '..', 'renderer');
const url = (...p) => pathToFileURL(path.join(renderer, ...p)).href;
const cell = (src, hit) => `<div class="c"><img src="${src}" alt="">${hit ? `<div id="hit" data-character="${hit}"></div>` : ''}</div>`;
const rows = [...CHARACTERS, EXTRA].map(({ id }) =>
  `<div class="r">${STATES.map((s) => cell(url('faces', id, `${s}.svg`))).join('')}${cell(url('faces', id, 'waiting.svg'), id)}</div>`);
rows.push(`<div class="r">${cell(url('faces', 'sleep.svg'))}${cell(url('faces', 'sleep.svg'), 'sleep')}</div>`);

const out = path.join(__dirname, '..', '..', 'local', 'face-sheet.html');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, `<!DOCTYPE html>
<meta charset="utf-8"><title>顔の一覧</title>
<link rel="stylesheet" href="${url('style.css')}">
<style>
html, body { width: 1160px; height: auto; overflow: auto; background: linear-gradient(90deg, #fff 50%, #333 50%); }
.r { display: flex; } .c { position: relative; width: 160px; height: 160px; margin: 2px; }
#hit { background: rgba(255, 0, 0, 0.4); }
</style>
${rows.join('\n')}
`);
console.log(`作りました: ${path.relative(process.cwd(), out)}`);
