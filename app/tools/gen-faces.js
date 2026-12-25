'use strict';
// 顔の SVG（キャラクター 5 体 × 状態 6 つと、眠った顔）を renderer/faces/ に作る。
// 使い方: node tools/gen-faces.js
// 自作の単純な図形だけで描く。色は状態を表し、キャラクターは形で区別する（色で区別すると状態と紛れるため）。

const fs = require('node:fs');
const path = require('node:path');

const STATES = {
  idle: { title: '待機', fill: '#A9B8C6', line: '#5F7184', ink: '#2B3440' },
  thinking: { title: '考え中', fill: '#7FA8F0', line: '#2F5DB3', ink: '#1F2A44' },
  tool: { title: 'ツールの実行中', fill: '#B79CE6', line: '#6A47A8', ink: '#2D2145' },
  waiting: { title: '判断待ち', fill: '#F5D55C', line: '#B58F0E', ink: '#4A3B05' },
  done: { title: '完了', fill: '#7FD39A', line: '#2E8B4F', ink: '#1D3B2A' },
  failed: { title: '失敗', fill: '#E27A7A', line: '#A32B2B', ink: '#3B1010' },
};

// 頭の形。cy は顔（目と口）の中心の高さ
const CHARACTERS = {
  neko: {
    label: 'ねこ', cy: 92,
    body: (c) => `
<path d="M30 66 L32 12 L74 38 Z M130 66 L128 12 L86 38 Z" fill="${c.fill}" stroke="${c.line}" stroke-width="4" stroke-linejoin="round"/>
<path d="M39 46 L40 27 L56 38 Z M121 46 L120 27 L104 38 Z" fill="#FFFFFF" opacity="0.55"/>
<ellipse cx="80" cy="92" rx="60" ry="54" fill="${c.fill}" stroke="${c.line}" stroke-width="4"/>
<path d="M8 88 L30 93 M8 106 L30 104 M152 88 L130 93 M152 106 L130 104" stroke="${c.ink}" stroke-width="3" stroke-linecap="round"/>
<path d="M75 95 L85 95 L80 101 Z" fill="${c.ink}"/>`,
  },
  usagi: {
    label: 'うさぎ', cy: 104,
    body: (c) => `
<ellipse cx="57" cy="40" rx="14" ry="37" transform="rotate(-6 57 40)" fill="${c.fill}" stroke="${c.line}" stroke-width="4"/>
<ellipse cx="103" cy="40" rx="14" ry="37" transform="rotate(6 103 40)" fill="${c.fill}" stroke="${c.line}" stroke-width="4"/>
<ellipse cx="57" cy="40" rx="6" ry="25" transform="rotate(-6 57 40)" fill="#FFFFFF" opacity="0.55"/>
<ellipse cx="103" cy="40" rx="6" ry="25" transform="rotate(6 103 40)" fill="#FFFFFF" opacity="0.55"/>
<ellipse cx="80" cy="106" rx="55" ry="47" fill="${c.fill}" stroke="${c.line}" stroke-width="4"/>
<ellipse cx="80" cy="107" rx="5" ry="3.5" fill="${c.ink}"/>`,
  },
  kuma: {
    label: 'くま', cy: 88,
    body: (c) => `
<circle cx="34" cy="42" r="20" fill="${c.fill}" stroke="${c.line}" stroke-width="4"/>
<circle cx="126" cy="42" r="20" fill="${c.fill}" stroke="${c.line}" stroke-width="4"/>
<circle cx="34" cy="42" r="9" fill="#FFFFFF" opacity="0.55"/>
<circle cx="126" cy="42" r="9" fill="#FFFFFF" opacity="0.55"/>
<circle cx="80" cy="90" r="60" fill="${c.fill}" stroke="${c.line}" stroke-width="4"/>
<ellipse cx="80" cy="113" rx="34" ry="25" fill="#FFFFFF" opacity="0.6"/>
<ellipse cx="80" cy="97" rx="9" ry="6" fill="${c.ink}"/>`,
  },
  robo: {
    label: 'ロボット', cy: 90,
    body: (c) => `
<line x1="80" y1="36" x2="80" y2="18" stroke="${c.line}" stroke-width="5"/>
<circle cx="80" cy="13" r="8" fill="${c.fill}" stroke="${c.line}" stroke-width="4"/>
<rect x="10" y="74" width="16" height="34" rx="5" fill="${c.line}"/>
<rect x="134" y="74" width="16" height="34" rx="5" fill="${c.line}"/>
<rect x="24" y="36" width="112" height="108" rx="16" fill="${c.fill}" stroke="${c.line}" stroke-width="4"/>
<rect x="36" y="58" width="88" height="70" rx="10" fill="#FFFFFF" opacity="0.45"/>
<g fill="${c.line}"><circle cx="36" cy="47" r="3"/><circle cx="124" cy="47" r="3"/><circle cx="36" cy="134" r="3"/><circle cx="124" cy="134" r="3"/></g>`,
  },
  kuroko: {
    label: '黒子', cy: 88,
    body: (c) => `
<path d="M80 8 C40 10 26 46 26 82 C26 112 16 130 8 150 L152 150 C144 130 134 112 134 82 C134 46 120 10 80 8 Z" fill="#26262B" stroke="#8A8A94" stroke-width="3" stroke-linejoin="round"/>
<path d="M42 50 Q80 40 118 50 L122 126 Q80 136 38 126 Z" fill="${c.fill}" stroke="${c.line}" stroke-width="4" stroke-linejoin="round"/>
<path d="M36 44 Q80 32 124 44" fill="none" stroke="#8A8A94" stroke-width="4" stroke-linecap="round"/>`,
  },
};

// 目と口。cy を基準に置く
function expression(state, cy, ink) {
  const eye = cy - 12;
  const mouth = cy + 24;
  const s = `fill="none" stroke="${ink}" stroke-width="5" stroke-linecap="round"`;
  const dots = (dx, y) => `<circle cx="${58 + dx}" cy="${y}" r="7" fill="${ink}"/><circle cx="${102 + dx}" cy="${y}" r="7" fill="${ink}"/>`;
  switch (state) {
    case 'idle': return `${dots(0, eye)}<path d="M66 ${mouth} Q80 ${mouth + 7} 94 ${mouth}" ${s}/>`;
    case 'thinking': return `${dots(4, eye - 5)}<path d="M70 ${mouth + 2} L92 ${mouth}" ${s}/>`;
    case 'tool': return `<path d="M48 ${eye - 14} L66 ${eye - 9} M112 ${eye - 14} L94 ${eye - 9}" ${s}/>${dots(0, eye + 2)}<path d="M70 ${mouth} L90 ${mouth}" ${s}/>`;
    case 'waiting': return [58, 102].map((x) => `<circle cx="${x}" cy="${eye}" r="10" fill="#FFFFFF" stroke="${ink}" stroke-width="3"/><circle cx="${x + 2}" cy="${eye - 2}" r="4.5" fill="${ink}"/>`).join('') + `<ellipse cx="80" cy="${mouth + 3}" rx="7" ry="6" fill="${ink}"/>`;
    case 'done': return `<path d="M46 ${eye + 4} Q58 ${eye - 11} 70 ${eye + 4} M90 ${eye + 4} Q102 ${eye - 11} 114 ${eye + 4}" ${s}/><path d="M62 ${mouth - 3} Q80 ${mouth + 16} 98 ${mouth - 3}" ${s}/>`;
    case 'failed': return `<path d="M49 ${eye - 8} L66 ${eye + 8} M66 ${eye - 8} L49 ${eye + 8} M94 ${eye - 8} L111 ${eye + 8} M111 ${eye - 8} L94 ${eye + 8}" ${s}/><path d="M66 ${mouth + 6} Q80 ${mouth - 5} 94 ${mouth + 6}" ${s}/>`;
  }
}

// 右下の印。考え中は点 3 つ、ツールは歯車、判断待ちは「?」
function badge(state, c) {
  const inner = {
    thinking: `<g fill="${c.line}"><circle cx="-8" r="3"/><circle r="3"/><circle cx="8" r="3"/></g>`,
    tool: `<g stroke="${c.line}" stroke-width="5" stroke-linecap="round">${[0, 45, 90, 135].map((a) => `<line x1="0" y1="-10" x2="0" y2="10" transform="rotate(${a})"/>`).join('')}</g><circle r="7" fill="${c.line}"/><circle r="3.5" fill="#FFFFFF"/>`,
    waiting: `<path d="M-6 -4 Q-6 -11 0 -11 Q7 -11 7 -5 Q7 -1 2 1 Q0 2 0 5" fill="none" stroke="${c.ink}" stroke-width="4" stroke-linecap="round"/><circle cy="11" r="2.6" fill="${c.ink}"/>`,
  }[state];
  return inner ? `\n<g transform="translate(134 134)"><circle r="18" fill="#FFFFFF" stroke="${c.line}" stroke-width="3"/>${inner}</g>` : '';
}

const wrap = (title, body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160" width="160" height="160">
<!-- tools/gen-faces.js で作った、自作の図形だけの顔（外部の画像・フォントは使わない） -->
<title>${title}</title>${body}
</svg>
`;

const out = path.join(__dirname, '..', 'renderer', 'faces');
for (const [id, ch] of Object.entries(CHARACTERS)) {
  fs.mkdirSync(path.join(out, id), { recursive: true });
  for (const [state, c] of Object.entries(STATES)) {
    fs.writeFileSync(path.join(out, id, `${state}.svg`), wrap(`${ch.label}: ${c.title}`, `${ch.body(c)}\n${expression(state, ch.cy, c.ink)}${badge(state, c)}`));
  }
}
// 眠った顔: 状態の色を使わず、どのキャラクターでもない丸い顔にする（待機中の Claude Code と間違えないため）
fs.writeFileSync(path.join(out, 'sleep.svg'), wrap('動いている Claude Code はありません', `
<circle cx="76" cy="90" r="56" fill="#F1F2F4" stroke="#A7ACB3" stroke-width="4"/>
<path d="M44 86 Q55 95 66 86 M86 86 Q97 95 108 86" fill="none" stroke="#6B7078" stroke-width="5" stroke-linecap="round"/>
<ellipse cx="76" cy="112" rx="6" ry="5" fill="#6B7078"/>
<path d="M112 34 H128 L112 52 H128 M136 10 H148 L136 24 H148" fill="none" stroke="#6B7078" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>`));
