# -*- coding: utf-8 -*-
"""Recolor the POP offline KB to the TikTok Shop landing palette:
black background, pink #F01E45 / #FE2C55 primary, cyan #25F4EE / #5DFCF6 secondary.
"""
import io, os, re

BASE = r"D:\AI\DSH\POP知识库离线版"
css_path = os.path.join(BASE, "styles.css")
s = io.open(css_path, encoding="utf-8").read()

# 1) variables
s = s.replace("--bg: #080b11;", "--bg: #000000;")
s = s.replace("--bg-soft: #0b0f16;", "--bg-soft: #08080a;")
s = s.replace("--panel: #111620;", "--panel: #0f0f12;")
s = s.replace("--panel-2: #151b27;", "--panel-2: #151518;")
s = s.replace("--panel-3: #1a2230;", "--panel-3: #1c1c20;")
s = s.replace("--text: #eef3fb;", "--text: #ffffff;")
s = s.replace("--text-soft: #c8d2e1;", "--text-soft: #d2d6dc;")
s = s.replace("--muted: #95a3b7;", "--muted: #9aa0a8;")
s = s.replace("--dim: #6f7d92;", "--dim: #6e737b;")
s = s.replace("--yellow: #ffe600;", "--yellow: #f01e45;")
s = s.replace("--yellow-rgb: 255, 230, 0;", "--yellow-rgb: 240, 30, 69;")
s = s.replace("--cyan: #5cc8ff;", "--cyan: #25f4ee;")
s = s.replace("--violet: #c79bff;", "--violet: #ff8fa3;")
s = s.replace("--green: #64e2a8;", "--green: #5dfcf6;")
s = s.replace("--red: #ff8ba0;", "--red: #f01e45;")

# 2) rgb glow colors
s = s.replace("255, 230, 0", "240, 30, 69")
s = s.replace("92, 200, 255", "37, 244, 238")

# 3) remaining hard-coded navy darks -> neutral blacks
hexmap = {
    "#080b11": "#000000", "#0b0f16": "#08080a", "#111620": "#0f0f12",
    "#151b27": "#151518", "#1a2230": "#1c1c20", "#111722": "#0f0f12",
    "#0d121a": "#0c0c0e", "#0b1017": "#0a0a0c", "#0c1118": "#0b0b0d",
    "#0d1118": "#0c0c0e", "#0e131b": "#0d0d10", "#0a0e15": "#08080a",
    "#121a26": "#161619", "#0f141d": "#101013", "#131a24": "#151519",
    "#1b2431": "#1e1e22", "#232f42": "#24242a",
    "#ffc400": "#f01e45",
    # text-ish cool whites -> neutral
    "#dce6f5": "#d9dce1", "#f3f7fc": "#f5f6f8", "#eaf1fb": "#eef0f3",
    "#f5f8ff": "#f7f8fa", "#ced7e6": "#ccd0d6", "#e0e9f7": "#e3e6ea",
    "#e6eefb": "#e9ecef", "#d8f1ff": "#d6f3f2", "#dbe4f0": "#d9dce1",
    "#9eacbf": "#9aa0a8", "#7f8da2": "#777c84",
}
for a, b in hexmap.items():
    s = s.replace(a, b)
    s = s.replace(a.upper(), b)

io.open(css_path, "w", encoding="utf-8").write(s)

# 4) app.js fallback accent
ap = os.path.join(BASE, "app.js")
j = io.open(ap, encoding="utf-8").read()
j = j.replace('"#ffe600"', '"#f01e45"')
io.open(ap, "w", encoding="utf-8").write(j)
print("recolored css/js")
left = sorted(set(re.findall(r"#[0-9a-fA-F]{6}", s)))
print("remaining hexes:", len(left))
io.open(os.path.join(BASE, "recolor.log"), "w", encoding="utf-8").write("\n".join(left))
