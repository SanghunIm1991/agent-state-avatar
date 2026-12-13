"""docs/images/run_prototype_flow.svg（段階 1 の試作の流れの図）を作り、機械的に点検する。

使い方: Python 3（標準ライブラリだけ）で `py -3.13 docs/images/run_prototype_flow_gen.py`
- 図に載せる語は docs/setup/run_prototype.md の語だけにする。
- 箱は横 1 列に並べ、矢印は横の直線だけにする。
- 点検に 1 件でも引っかかれば、SVG を書かずに終了コード 1 で終わる。
- 文字幅は見積もり（全角 1.0em・半角 0.62em・太字は 5% 増し）。表示する環境の字体で多少変わる。
"""
import os
import sys
import xml.etree.ElementTree as ET
from xml.sax.saxutils import escape

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "run_prototype_flow.svg")
FONT = "system-ui,-apple-system,'Segoe UI','Yu Gothic UI','Meiryo','Hiragino Sans','Noto Sans JP',sans-serif"

# 箱はすべて同じ色と太さ（違いに意味を持たせない）
FILL, STROKE, INK, NOTE = "#e8f1fb", "#1f5fa8", "#0b2a4a", "#555555"
STROKE_W = 1.6
SIZE, NOTE_SIZE, LINE_H = 13, 12, 19

MARGIN, BOX_W, BOX_H, GAP = 30, 170, 96, 50
TOP = 24
# (箱の文字の行, 箱の下の注記〈その部分を扱う節〉)
BOXES = [
    (["Claude Code", "状態が変わると", "フックを呼ぶ"], "5 節で起動し直す"),
    (["フックの", "スクリプト", "avatar-state.sh"], "5 節で登録する"),
    (["状態のフォルダ", "<session_id>.json", "（状態だけを書く）"], "4 節で場所を確かめる"),
    (["Electron の", "アプリ", "0.5 秒ごとに読む"], "3 節で起動する"),
    (["顔", "6 枚の SVG を", "切り替える"], "6 節で確かめる"),
]
W = MARGIN * 2 + len(BOXES) * BOX_W + (len(BOXES) - 1) * GAP
NOTE_Y = TOP + BOX_H + 26
H = NOTE_Y + 18


def tw(s, size, bold=False):
    w = sum(size * (0.62 if ord(ch) < 0x2E80 else 1.0) for ch in s)
    return w * (1.05 if bold else 1.0)


def box_x(i):
    return MARGIN + i * (BOX_W + GAP)


def check():
    errs = []
    for i, (lines, note) in enumerate(BOXES):
        x = box_x(i)
        for j, s in enumerate(lines):
            bold = j == 0
            if tw(s, SIZE, bold) > BOX_W - 16:
                errs.append(f"箱 {i} の行 {j} がはみ出す: {s}")
        if len(lines) * LINE_H > BOX_H - 12:
            errs.append(f"箱 {i} の行が多すぎる")
        nw = tw(note, NOTE_SIZE)
        if nw > BOX_W + GAP - 8:
            errs.append(f"注記 {i} が隣とぶつかる: {note}")
        if x + BOX_W / 2 - nw / 2 < 0 or x + BOX_W / 2 + nw / 2 > W:
            errs.append(f"注記 {i} が図の外に出る")
        if x + BOX_W > W - MARGIN + 0.1:
            errs.append(f"箱 {i} が図の外に出る")
    if GAP < 30:
        errs.append("矢印の間隔が狭すぎる")
    return errs


def render():
    out = [
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}" '
        f'font-family="{escape(FONT)}" role="img" aria-labelledby="t">',
        '<title id="t">段階 1 の試作の流れ: Claude Code がフックを呼び、スクリプトが状態のフォルダに状態を書き、'
        'アプリがそれを読んで顔を切り替える</title>',
        '<defs><marker id="arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" '
        f'orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="{STROKE}"/></marker></defs>',
        f'<rect x="0" y="0" width="{W}" height="{H}" fill="#ffffff"/>',
    ]
    cy = TOP + BOX_H / 2
    # 矢印を先に描き、箱を上に重ねる
    for i in range(len(BOXES) - 1):
        x1 = box_x(i) + BOX_W
        x2 = box_x(i + 1) - 2
        out.append(f'<line x1="{x1}" y1="{cy}" x2="{x2}" y2="{cy}" stroke="{STROKE}" '
                   f'stroke-width="{STROKE_W}" marker-end="url(#arr)"/>')
    for i, (lines, note) in enumerate(BOXES):
        x = box_x(i)
        out.append(f'<rect x="{x}" y="{TOP}" width="{BOX_W}" height="{BOX_H}" rx="8" fill="{FILL}" '
                   f'stroke="{STROKE}" stroke-width="{STROKE_W}"/>')
        y0 = cy - (len(lines) - 1) * LINE_H / 2 + SIZE * 0.35
        for j, s in enumerate(lines):
            weight = ' font-weight="bold"' if j == 0 else ""
            out.append(f'<text x="{x + BOX_W / 2}" y="{y0 + j * LINE_H:.1f}" font-size="{SIZE}" '
                       f'text-anchor="middle" fill="{INK}"{weight}>{escape(s)}</text>')
        out.append(f'<text x="{x + BOX_W / 2}" y="{NOTE_Y}" font-size="{NOTE_SIZE}" '
                   f'text-anchor="middle" fill="{NOTE}">{escape(note)}</text>')
    out.append("</svg>")
    return "\n".join(out) + "\n"


def main():
    errs = check()
    if errs:
        for e in errs:
            print("NG:", e)
        sys.exit(1)
    svg = render()
    ET.fromstring(svg)  # XML として読めることを確かめる
    with open(OUT, "w", encoding="utf-8", newline="\n") as f:
        f.write(svg)
    print("checks passed; wrote", OUT)


if __name__ == "__main__":
    main()
