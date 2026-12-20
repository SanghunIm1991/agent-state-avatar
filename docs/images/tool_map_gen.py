"""docs/images/tool_map.svg（ツールの層と候補の構成図）を作り、機械的に点検する。

使い方: Python 3（標準ライブラリだけ）で `python docs/images/tool_map_gen.py`（Windows では `py docs/images/tool_map_gen.py` も可）
- 標準ライブラリだけを使う。外部のフォント・画像は読み込まない。
- 図に載せる語は docs/tool_guide.md と docs/architecture_options.md の語だけにする。
- 点検（check）に1件でも引っかかれば、SVG を書かずに終了コード 1 で終わる。
- 文字幅は見積もり（全角 1.0em・半角 0.62em・太字は 5% 増し）。表示する環境の字体で多少変わる。
"""
import os
import sys
import xml.etree.ElementTree as ET
from xml.sax.saxutils import escape

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "tool_map.svg")
FONT = "system-ui,-apple-system,'Segoe UI','Yu Gothic UI','Meiryo','Hiragino Sans','Noto Sans JP',sans-serif"
W = 1200

# 区分 -> (塗り, 線の色, 破線の指定, 文字色)。線の太さはすべて同じ（太さに意味を持たせない）
CAT = {
    "must": ("#e8f1fb", "#1f5fa8", None, "#0b2a4a"),       # 必ず使う（競合なし）
    "compete": ("#fff3dc", "#c07400", None, "#4a2d00"),    # 競合する候補（未決）
    "decided": ("#e5f5eb", "#1e8a4c", None, "#0b3a20"),    # 決定済み
    "rejected": ("#f4f4f4", "#9a9a9a", "3 3", "#5E5E5E"),  # 採らなかった（灰色の点線で弱く見せる）
    "later": ("#f2ebfa", "#7a4fb0", "8 4", "#33204d"),     # 後の段階で決める
}
LEGEND = [
    ("must", "必ず使う（競合なし）"),
    ("compete", "競合する候補（未決）"),
    ("decided", "決定済み"),
    ("rejected", "採らなかった"),
    ("later", "後の段階で決める"),
]
STROKE_W = 1.6


def tw(s, size, bold=False):
    w = sum(size * (0.62 if ord(ch) < 0x2E80 else 1.0) for ch in s)
    return w * (1.05 if bold else 1.0)


boxes = {}   # id -> dict(x,y,w,h,cat,lines)
frames = {}  # id -> dict(x,y,w,h,title)
arrows = []  # dict(a,b,p1,p2,label)
texts = []   # dict(x,y,s,size,bold,anchor,fill)


def box(bid, x, y, w, h, cat, lines):
    boxes[bid] = dict(x=x, y=y, w=w, h=h, cat=cat, lines=lines)


def frame(fid, x, y, w, h, title=None):
    frames[fid] = dict(x=x, y=y, w=w, h=h, title=title)


def text(x, y, s, size=12, bold=False, anchor="start", fill="#222222"):
    texts.append(dict(x=x, y=y, s=s, size=size, bold=bold, anchor=anchor, fill=fill))


def node(nid):
    return boxes.get(nid) or frames[nid]


def arrow(a, b, p1, p2, label=None):
    arrows.append(dict(a=a, b=b, p1=p1, p2=p2, label=label))


# ---------------- 座標の定義 ----------------
LX = 12                  # 層のラベルの左端
MX0, CW, CG = 160, 130, 12   # 本流の列: 左端・箱の幅・列の間
COL = [MX0 + i * (CW + CG) for i in range(5)]
MX1 = COL[4] + CW
MC = (MX0 + MX1) / 2          # 本流の中心
BH = 40                  # 本流の箱の高さ
GAP = 30                 # 層の間（矢印の長さ）
FP = 10                  # 層をまとめる枠の内側の余白

text(LX, 30, "ツールの層と候補の構成図（agent-state-avatar）", size=18, bold=True)


def layer_label(y_top, lines, sub=None):
    y = y_top + 16
    for i, s in enumerate(lines):
        text(LX, y, s, size=12.5, bold=True, fill="#333333")
        y += 17
    if sub:
        for s in sub:
            text(LX, y, s, size=10.5, fill="#555555")
            y += 14


# 層1
y1 = 56
box("cc", MC - 100, y1, 200, BH, "must", ["Claude Code"])
layer_label(y1 + 3, ["1. 状態を出すもの"])
# 層2
y2 = y1 + BH + GAP
box("hook", MC - 100, y2, 200, BH, "must", ["Claude Code のフック"])
layer_label(y2 - 5, ["2. 状態を知らせる", "仕組み"])
# 層3（4つの候補を、本流の中心にそろえて並べる）
y3f = y2 + BH + GAP
y3 = y3f + FP
x3 = MC - (4 * CW + 3 * CG) / 2
# フックのスクリプトは bash に決めた（2026-12-13）。ほかの3つは採らなかった
for i, (bid, name) in enumerate([("ps", "PowerShell"), ("bash", "bash"), ("node3", "Node.js"), ("py3", "Python")]):
    box(bid, x3 + i * (CW + CG), y3, CW, BH, "decided" if bid == "bash" else "rejected", [name])
frame("L3", x3 - FP, y3f, 4 * CW + 3 * CG + 2 * FP, BH + 2 * FP)
layer_label(y3f + 4, ["3. フックの", "スクリプトの言語"])
# 層4
y4 = y3f + BH + 2 * FP + GAP
box("file", MC - 100, y4, 200, BH + 4, "decided", ["セッションごとのファイル", "（試作で使う）"])
box("http", MC + 120, y4, 200, BH + 4, "rejected", ["手元の HTTP"])
layer_label(y4 + 3, ["4. 状態の受け渡し"])
# 層5（枠の上下を広めにとり、右の列からの矢印を2本受ける）
y5f = y4 + BH + 4 + GAP
FP5 = 18
y5 = y5f + FP5
# 基盤は Electron に決めた（docs/qa_log.md 2026-12-12）。ほかの4つは採らなかった
for i, (bid, name) in enumerate([("electron", "Electron"), ("tauri", "Tauri"), ("godot", "Godot"),
                                 ("tk", "tkinter"), ("pyside", "PySide6")]):
    box(bid, COL[i], y5, CW, BH, "decided" if bid == "electron" else "rejected", [name])
frame("L5", MX0 - FP, y5f, MX1 - MX0 + 2 * FP, BH + 2 * FP5)
layer_label(y5f + 8, ["5. ウィンドウを作る", "仕組み（基盤）"])
# 層6（各基盤の真下に、その基盤のものだけ）
y6 = y5f + BH + 2 * FP5 + GAP
G6 = 8
box("node6", COL[0], y6, CW, BH, "must", ["Node.js", "（層3と同じ）"])
# 採らなかった基盤のときに要るものは「採らなかった」
box("rust", COL[1], y6, CW, BH, "rejected", ["Rust"])
box("msvc", COL[1], y6 + BH + G6, CW, BH, "rejected", ["Microsoft C++", "Build Tools"])
box("webview2", COL[1], y6 + 2 * (BH + G6), CW, BH, "rejected", ["WebView2"])
box("godoted", COL[2], y6, CW, BH, "rejected", ["Godot のエディタ"])
box("py6", COL[3], y6, COL[4] + CW - COL[3], BH, "rejected", ["Python", "（層3と同じ）"])
layer_label(y6 - 2, ["6. 基盤を動かす・", "作るのに要るもの"], sub=["（基盤を選ぶと決まる）"])
y6end = y6 + 3 * BH + 2 * G6
# 層7（Electron と Tauri の列の下にだけ）
y7 = y6end + GAP
H7, G7 = 30, 6
w7 = COL[1] + CW - COL[0]
for i, (bid, name) in enumerate([("three", "three.js"), ("threevrm", "@pixiv/three-vrm"), ("vrm", "形式 VRM")]):
    box(bid, COL[0], y7 + i * (H7 + G7), w7, H7, "must", [name])
layer_label(y7 - 2, ["7. 画面の描画", "（段階3の 3D）"])
text(COL[2], y7 + 22, "層7の3つは、段階3で VRM を表示する場合に必ず使う", size=11.5, fill="#333333")
text(COL[2], y7 + 40, "（基盤の Electron は Web の技術）", size=11.5, fill="#333333")
y7end = y7 + 3 * H7 + 2 * G7
# 層12（全体の下）
y12 = y7end + GAP
box("git", MC - CW - CG / 2, y12, CW, BH, "must", ["Git"])
box("github", MC + CG / 2, y12, CW, BH, "must", ["GitHub"])
layer_label(y12 - 2, ["12. 作ったものの", "管理と公開"])
y12end = y12 + BH

# ---------------- 右の列（素材と声） ----------------
SX0, SX1 = 960, 1188          # 右の列の外枠
IX0, IX1 = SX0 + 6, SX1 - 6   # 内側の枠
SBH, SBG = 22, 4              # 右の列の箱の高さ・間
TITLE_H = 24


def side_group(fid, y, title, cat, names):
    n = len(names)
    h = TITLE_H + n * SBH + (n - 1) * SBG + 8
    frame(fid, IX0, y, IX1 - IX0, h, title)
    for i, nm in enumerate(names):
        c = cat[i] if isinstance(cat, list) else cat
        box(f"{fid}_{i}", IX0 + 8, y + TITLE_H + i * (SBH + SBG), IX1 - IX0 - 16, SBH, c, [(nm, 12)])
    return y + h


ARROW_A = y5f + 12                 # 「素材」の矢印の高さ
ARROW_B = y5f + BH + 2 * FP5 - 12  # 「段階4: 文を送る」の矢印の高さ
# 素材の外枠: 下端を ARROW_A の少し下にそろえ、上へ積む
g8 = ["Krita", "Inkscape", "Claude が書く SVG", "フリー素材"]
g9 = ["Live2D", "Inochi2D"]
g10 = ["VRoid Studio", "Blender"]
def gh(n): return TITLE_H + n * SBH + (n - 1) * SBG + 8
inner_total = gh(4) + gh(2) + gh(2) + 2 * 6
asset_bot = ARROW_A + 12
asset_top = asset_bot - inner_total - 2 * 6
frame("assets", SX0, asset_top, SX1 - SX0, asset_bot - asset_top)
yy = asset_top + 6
# 段階1の仮の絵は Claude が書く SVG に決めた（2026-12-13）。ほかは後の段階で決める
yy = side_group("L8", yy, "8. 絵を作る（段階1の 2D）", ["later", "later", "decided", "later"], g8) + 6
yy = side_group("L9", yy, "9. 2D の動き（段階2）", "later", g9) + 6
yy = side_group("L10", yy, "10. 3D のモデルを作る（段階3）", "later", g10)
# 声の枠: 上端を ARROW_B の上に置く
voice_top = ARROW_B - 12
side_group("L11", voice_top, "11. 声（段階4）", "later", ["VOICEVOX", "Piper", "OS 標準の読み上げ"])
frames["L11"]["x"], frames["L11"]["w"] = SX0, SX1 - SX0
for i in range(3):
    boxes[f"L11_{i}"]["x"], boxes[f"L11_{i}"]["w"] = SX0 + 8, SX1 - SX0 - 16

# ---------------- 矢印 ----------------
L3f, L5f = frames["L3"], frames["L5"]
arrow("cc", "hook", (MC, y1 + BH), (MC, y2))
arrow("hook", "L3", (MC, y2 + BH), (MC, L3f["y"]))
arrow("L3", "file", (MC, L3f["y"] + L3f["h"]), (MC, y4))
arrow("file", "L5", (MC, y4 + BH + 4), (MC, L5f["y"]))
arrow("assets", "L5", (SX0, ARROW_A), (L5f["x"] + L5f["w"], ARROW_A), label="素材")
arrow("L5", "L11", (L5f["x"] + L5f["w"], ARROW_B), (SX0, ARROW_B), label="段階4: 文を送る")

# ---------------- 凡例と出どころ ----------------
# 凡例は右の列の下の空きに縦に並べる
f11 = frames["L11"]
ylg = f11["y"] + f11["h"] + 30
legend_boxes = []
ly = ylg + TITLE_H + 2
for cat, label in LEGEND:
    legend_boxes.append((SX0 + 12, ly, 30, 18, cat))
    text(SX0 + 52, ly + 14, label, size=12, fill="#222222")
    ly += 28
text(SX0 + 12, ly + 14, "矢印: 状態・データが流れる向き", size=12, fill="#222222")
ly += 28
frame("legend", SX0, ylg, SX1 - SX0, ly - ylg + 4, "凡例")
# 出どころは図の下に1行
ysrc = y12end + 36
text(LX, ysrc, "出どころ: docs/tool_guide.md（2026-12-13 時点。未決のものは今後変わる）", size=12, fill="#444444")
H = int(max(ysrc + 14, ly + 4 + 10))


# ---------------- 点検 ----------------
def box_lines(b):
    """箱の中の各行の (cx, baseline, s, size, bold)。"""
    lines = b["lines"]
    spec = []
    for i, ln in enumerate(lines):
        if isinstance(ln, tuple):
            spec.append((ln[0], ln[1], False))
        else:
            spec.append((ln, 12.5 if i == 0 else 10.5, i == 0))
    g = 5
    total = sum(s[1] for s in spec) + g * (len(spec) - 1)
    y = b["y"] + (b["h"] - total) / 2
    out = []
    for s, sz, bd in spec:
        y += sz
        out.append((b["x"] + b["w"] / 2, y - 1.5, s, sz, bd))
        y += g
    return out


def frame_title_pos(f):
    return f["x"] + 8, f["y"] + 17


def text_bbox(x, y, s, size, bold, anchor):
    w = tw(s, size, bold)
    x0 = {"start": x, "middle": x - w / 2, "end": x - w}[anchor]
    return (x0, y - size, x0 + w, y + 0.25 * size)


def label_geom(ar):
    (x1, y1), (x2, y2) = ar["p1"], ar["p2"]
    size = 11
    cx, ty = (x1 + x2) / 2, y1 - 5
    return cx, ty, size, text_bbox(cx, ty, ar["label"], size, False, "middle")


def all_texts():
    """(名前, bbox, 種類) の一覧。種類: free / label / ftitle / box:<id>"""
    out = []
    for t in texts:
        out.append((t["s"], text_bbox(t["x"], t["y"], t["s"], t["size"], t["bold"], t["anchor"]), "free"))
    for ar in arrows:
        if ar["label"]:
            out.append((ar["label"], label_geom(ar)[3], "label"))
    for fid, f in frames.items():
        if f["title"]:
            x, y = frame_title_pos(f)
            out.append((f["title"], text_bbox(x, y, f["title"], 12, True, "start"), "ftitle:" + fid))
    for bid, b in boxes.items():
        for (cx, y, s, sz, bd) in box_lines(b):
            out.append((s, text_bbox(cx, y, s, sz, bd, "middle"), "box:" + bid))
    return out


def inter(a, b):
    return a[0] < b[2] and b[0] < a[2] and a[1] < b[3] and b[1] < a[3]


def rect(n):
    return (n["x"], n["y"], n["x"] + n["w"], n["y"] + n["h"])


def contains(outer, inner):
    return outer[0] <= inner[0] and outer[1] <= inner[1] and inner[2] <= outer[2] and inner[3] <= outer[3]


def check():
    errs = []
    T = all_texts()
    # 1. 箱の文字がはみ出さない（左右に 6 ずつの余白、上下も箱の内側）
    for bid, b in boxes.items():
        for (cx, y, s, sz, bd) in box_lines(b):
            bb = text_bbox(cx, y, s, sz, bd, "middle")
            if bb[0] < b["x"] + 6 or bb[2] > b["x"] + b["w"] - 6 or bb[1] < b["y"] + 1 or bb[3] > b["y"] + b["h"] - 1:
                errs.append(f"text overflow in box {bid}: '{s}'")
    # 2. 箱どうしが重ならない
    ids = list(boxes)
    for i in range(len(ids)):
        for j in range(i + 1, len(ids)):
            if inter(rect(boxes[ids[i]]), rect(boxes[ids[j]])):
                errs.append(f"box overlap {ids[i]} / {ids[j]}")
    # 3. 箱は、どれかの枠に入るか、どの枠にも重ならない（枠の線をまたがない）
    for bid, b in boxes.items():
        for fid, f in frames.items():
            if inter(rect(b), rect(f)) and not contains(rect(f), rect(b)):
                errs.append(f"box {bid} straddles frame {fid}")
    # 4. 枠どうし: 入れ子か、離れている
    fids = list(frames)
    for i in range(len(fids)):
        for j in range(i + 1, len(fids)):
            a, c = rect(frames[fids[i]]), rect(frames[fids[j]])
            if inter(a, c) and not (contains(a, c) or contains(c, a)):
                errs.append(f"frames overlap {fids[i]} / {fids[j]}")
    # 5. 枠の見出しが、枠の中の箱・枠に重ならない
    for (s, bb, kind) in T:
        if kind.startswith("ftitle:"):
            fid = kind.split(":")[1]
            if not contains(rect(frames[fid]), bb):
                errs.append(f"frame title '{s}' sticks out of frame {fid}")
    # 6. 矢印
    for k, ar in enumerate(arrows):
        (x1, y1), (x2, y2) = ar["p1"], ar["p2"]
        name = f"{ar['a']}->{ar['b']}"
        if x1 != x2 and y1 != y2:
            errs.append(f"diagonal arrow {name}")
        if (x1, y1) == (x2, y2) or abs(x1 - x2) + abs(y1 - y2) < 16:
            errs.append(f"arrow too short {name}")
        for end, nid in (((x1, y1), ar["a"]), ((x2, y2), ar["b"])):
            n = node(nid)
            on_v = (abs(end[0] - n["x"]) < 0.01 or abs(end[0] - n["x"] - n["w"]) < 0.01) and n["y"] <= end[1] <= n["y"] + n["h"]
            on_h = (abs(end[1] - n["y"]) < 0.01 or abs(end[1] - n["y"] - n["h"]) < 0.01) and n["x"] <= end[0] <= n["x"] + n["w"]
            if not (on_v or on_h):
                errs.append(f"arrow end not on edge of {nid}: {end}")
        seg = (min(x1, x2), min(y1, y2), max(x1, x2), max(y1, y2))
        # 端点以外の箱・枠を通らない（端点の枠の中の箱も通らない）
        for bid, b in boxes.items():
            if bid in (ar["a"], ar["b"]):
                continue
            r = rect(b)
            if seg[0] <= r[2] and r[0] <= seg[2] and seg[1] <= r[3] and r[1] <= seg[3]:
                errs.append(f"arrow {name} crosses box {bid}")
        for fid, f in frames.items():
            if fid in (ar["a"], ar["b"]):
                continue
            r = rect(f)
            if seg[0] <= r[2] and r[0] <= seg[2] and seg[1] <= r[3] and r[1] <= seg[3]:
                # 端点の箱・枠を包む枠は、線がその中だけにあれば可
                if not contains(r, seg):
                    errs.append(f"arrow {name} crosses frame {fid}")
        # 文字の上を通らない
        for (s, bb, kind) in T:
            if seg[0] <= bb[2] and bb[0] <= seg[2] and seg[1] <= bb[3] and bb[1] <= seg[3]:
                errs.append(f"arrow {name} touches text '{s}'")
        # 線どうしが交差しない（端点の共有は可）
        for m in range(k + 1, len(arrows)):
            (u1, v1), (u2, v2) = arrows[m]["p1"], arrows[m]["p2"]
            s2 = (min(u1, u2), min(v1, v2), max(u1, u2), max(v1, v2))
            if seg[0] <= s2[2] and s2[0] <= seg[2] and seg[1] <= s2[3] and s2[1] <= seg[3]:
                if not ({(x1, y1), (x2, y2)} & {(u1, v1), (u2, v2)}):
                    errs.append(f"arrows cross {name} x {arrows[m]['a']}->{arrows[m]['b']}")
    # 7. 箱の外の文字が箱に重ならない。文字どうしが重ならない
    for (s, bb, kind) in T:
        for bid, b in boxes.items():
            if kind == "box:" + bid:
                continue
            if inter(bb, rect(b)):
                errs.append(f"text '{s}' overlaps box {bid}")
        for (lx_, ly_, lw, lh, _) in legend_boxes:
            if inter(bb, (lx_, ly_, lx_ + lw, ly_ + lh)):
                errs.append(f"text '{s}' overlaps legend swatch")
    for i in range(len(T)):
        for j in range(i + 1, len(T)):
            if inter(T[i][1], T[j][1]):
                errs.append(f"texts overlap '{T[i][0]}' / '{T[j][0]}'")
    # 8. 自由な文字・矢印のラベルが、枠の線に重ならない
    for (s, bb, kind) in T:
        if kind in ("free", "label"):
            for fid, f in frames.items():
                r = rect(f)
                if inter(bb, r) and not contains(r, bb):
                    errs.append(f"text '{s}' touches border of frame {fid}")
    # 9. viewBox の内側（外周 4 の余白）
    for bid, b in boxes.items():
        r = rect(b)
        if r[0] < 4 or r[1] < 4 or r[2] > W - 4 or r[3] > H - 4:
            errs.append(f"box {bid} outside viewBox")
    for fid, f in frames.items():
        r = rect(f)
        if r[0] < 4 or r[1] < 4 or r[2] > W - 4 or r[3] > H - 4:
            errs.append(f"frame {fid} outside viewBox")
    for (s, bb, kind) in T:
        if bb[0] < 4 or bb[1] < 4 or bb[2] > W - 4 or bb[3] > H - 4:
            errs.append(f"text '{s}' outside viewBox")
    # 10. 同じ層の候補の箱は同じ大きさ（層6の Python は2列にまたがる決まり）
    groups = {
        "L3": ["ps", "bash", "node3", "py3"], "L4": ["file", "http"],
        "L5": ["electron", "tauri", "godot", "tk", "pyside"],
        "L6": ["node6", "rust", "msvc", "webview2", "godoted"], "L7": ["three", "threevrm", "vrm"],
        "L8": [f"L8_{i}" for i in range(4)], "L9": ["L9_0", "L9_1"], "L10": ["L10_0", "L10_1"],
        "L11": [f"L11_{i}" for i in range(3)], "L12": ["git", "github"],
    }
    for g, mem in groups.items():
        sizes = {(boxes[m]["w"], boxes[m]["h"]) for m in mem}
        if len(sizes) != 1:
            errs.append(f"boxes in {g} differ in size: {sizes}")
    # 11. 余白の偏り（内容の外接矩形と viewBox の左右・下の余白）
    rs = [rect(b) for b in boxes.values()] + [rect(f) for f in frames.values()] + [t[1] for t in T]
    minx, maxx = min(r[0] for r in rs), max(r[2] for r in rs)
    maxy = max(r[3] for r in rs)
    print(f"margins: left={minx:.0f} right={W - maxx:.0f} bottom={H - maxy:.0f}")
    if W - maxx > 40 or H - maxy > 40:
        errs.append("large empty margin on right or bottom")
    return errs


# ---------------- 書き出し（背景の枠 → 線 → 箱 → 文字） ----------------
def render():
    o = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}" font-family="{FONT}">',
         '<title>ツールの層と候補の構成図</title>',
         '<defs><marker id="ah" viewBox="0 0 10 10" refX="9.5" refY="5" markerWidth="7" markerHeight="7" orient="auto">'
         '<path d="M0,0 L10,5 L0,10 z" fill="#333333"/></marker></defs>',
         f'<rect x="0" y="0" width="{W}" height="{H}" fill="#ffffff"/>']
    # 外側の枠から描く（入れ子の内側を後に）
    for fid in sorted(frames, key=lambda k: -frames[k]["w"] * frames[k]["h"]):
        f = frames[fid]
        inner = any(contains(rect(g), rect(f)) for gid, g in frames.items() if gid != fid)
        fill = "#ffffff" if inner else "#f6f6f6"
        o.append(f'<rect x="{f["x"]}" y="{f["y"]}" width="{f["w"]}" height="{f["h"]}" rx="8" fill="{fill}" stroke="#c4c4c4" stroke-width="1.2"/>')
    for ar in arrows:
        (x1, y1), (x2, y2) = ar["p1"], ar["p2"]
        o.append(f'<line x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}" stroke="#333333" stroke-width="{STROKE_W}" marker-end="url(#ah)"/>')

    def rect_el(x, y, w, h, cat):
        fill, stroke, dash, _ = CAT[cat]
        d = f' stroke-dasharray="{dash}"' if dash else ""
        return f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="5" fill="{fill}" stroke="{stroke}" stroke-width="{STROKE_W}"{d}/>'

    for b in boxes.values():
        o.append(rect_el(b["x"], b["y"], b["w"], b["h"], b["cat"]))
    for (x, y, w, h, cat) in legend_boxes:
        o.append(rect_el(x, y, w, h, cat))
    for f in frames.values():
        if f["title"]:
            x, y = frame_title_pos(f)
            o.append(f'<text x="{x}" y="{y}" font-size="12" font-weight="bold" fill="#333333">{escape(f["title"])}</text>')
    for b in boxes.values():
        col = CAT[b["cat"]][3]
        for i, (cx, y, s, sz, bd) in enumerate(box_lines(b)):
            fill = col if i == 0 else ("#5E5E5E" if b["cat"] == "rejected" else "#333333")
            o.append(f'<text x="{cx}" y="{y}" font-size="{sz}" font-weight="{"bold" if bd else "normal"}" text-anchor="middle" fill="{fill}">{escape(s)}</text>')
    for ar in arrows:
        if ar["label"]:
            cx, ty, sz, _ = label_geom(ar)
            o.append(f'<text x="{cx}" y="{ty}" font-size="{sz}" text-anchor="middle" fill="#333333">{escape(ar["label"])}</text>')
    for t in texts:
        o.append(f'<text x="{t["x"]}" y="{t["y"]}" font-size="{t["size"]}" font-weight="{"bold" if t["bold"] else "normal"}" text-anchor="{t["anchor"]}" fill="{t["fill"]}">{escape(t["s"])}</text>')
    o.append("</svg>")
    return "\n".join(o) + "\n"


if __name__ == "__main__":
    errs = check()
    if errs:
        print("CHECK FAILED:")
        for e in errs:
            print("  -", e)
        sys.exit(1)
    with open(OUT, "w", encoding="utf-8", newline="\n") as fp:
        fp.write(render())
    root = ET.parse(OUT).getroot()
    print("checks passed; wrote", OUT)
    print("texts:")
    for el in root.iter("{http://www.w3.org/2000/svg}text"):
        print("  ", el.text)
