# -*- coding: utf-8 -*-
"""Copy the reference app shell and rebrand it for the POP knowledge base."""
import io, os, re

REF = r"D:\AI\DSH\美客多卖家大学离线知识库"
OUT = r"D:\AI\DSH\POP知识库离线版"

def rd(name):
    return io.open(os.path.join(REF, name), encoding="utf-8").read()

# ---------- index.html ----------
h = rd("index.html")
h = h.replace("美客多卖家大学离线知识库：平台动态、运营课堂、选品洞察，支持模块切换、知识地图与全文搜索。",
              "TikTok Shop POP 知识库离线版：美国 / 东南亚 · 跨境规则中心与跨境功能指南，支持模块切换、知识地图与全文搜索。")
h = h.replace("<title>美客多卖家大学 · 离线知识库</title>", "<title>TikTok Shop POP 知识库 · 离线知识库</title>")
h = h.replace('aria-label="美客多卖家大学离线知识库首页"', 'aria-label="TikTok Shop POP 知识库首页"')
h = h.replace('<span class="brand-mark" aria-hidden="true">ML</span>', '<span class="brand-mark" aria-hidden="true">POP</span>')
h = h.replace("<strong>卖家大学</strong>", "<strong>TikTok Shop</strong>")
h = h.replace("<span>离线知识库</span>", "<span>POP 知识库</span>")
h = h.replace("内容整理自美客多中国官网卖家大学。按你的需求，<b>官方直播</b>未收录。",
              "内容整理自 TikTok Shop 跨境学习中心公开页面（美国 / 东南亚 · 规则中心与功能指南），可离线浏览，每日自动同步。")
# favicon: ML -> POP, yellow -> TikTok red
h = h.replace("fill='%23FFE600'", "fill='%23FE2C55'")
h = h.replace(">ML<", ">POP<")
h = h.replace("font-size='28'", "font-size='22'")
h = h.replace("美客多卖家大学离线知识库：", "TikTok Shop POP 知识库：")
io.open(os.path.join(OUT, "index.html"), "w", encoding="utf-8").write(h)

# ---------- styles.css ----------
c = rd("styles.css")
c = c.replace("Mercado Libre Seller University · Offline Knowledge Base",
              "TikTok Shop POP Knowledge Base · Offline Edition")
io.open(os.path.join(OUT, "styles.css"), "w", encoding="utf-8").write(c)

# ---------- app.js ----------
j = rd("app.js")
reps = [
    ("MERCADO LIBRE · SELLER UNIVERSITY", "TIKTOK SHOP · POP 知识库"),
    ('<span class="footer-mark" aria-hidden="true">ML</span>', '<span class="footer-mark" aria-hidden="true">POP</span>'),
    ('" target="_blank" rel="noopener noreferrer">美客多中国官网 · 卖家大学</a>，版权归美客多（Mercado Libre）所有，仅供离线学习与内部参考。</p>',
     '" target="_blank" rel="noopener noreferrer">TikTok Shop 跨境学习中心</a>，内容供离线学习与内部参考。</p>'),
    ('<span class="map-root-mark" aria-hidden="true">ML</span>', '<span class="map-root-mark" aria-hidden="true">POP</span>'),
    ('"<strong>美客多卖家大学</strong>"', '"<strong>TikTok Shop POP 知识库</strong>"'),
    ("'<h1>美客多卖家大学 <span class=\"hero-title-accent\">离线知识库</span></h1>'",
     "'<h1>TikTok Shop POP 知识库 <span class=\"hero-title-accent\">离线知识库</span></h1>'"),
    ('" · 美客多卖家大学知识库"', '" · TikTok Shop POP 知识库"'),
    ('" · 美客多卖家大学知识库"', '" · TikTok Shop POP 知识库"'),
    ('"美客多卖家大学 · 离线知识库"', '"TikTok Shop POP 知识库 · 离线知识库"'),
    ("ml-kb-font-scale", "pop-kb-font-scale"),
]
for a, b in reps:
    if a not in j:
        print("MISS:", a[:60])
    j = j.replace(a, b)

# add a shield-style icon for rules modules
needle = "    guide:\n"
icon = "    rules:\n      '<path d=\"M12 3 4 5.5v6c0 4.6 3.4 7.9 8 9 4.6-1.1 8-4.4 8-9v-6L12 3Z\"/><path d=\"m9 12 2 2 4-4\"/>',\n"
if "    rules:\n" not in j:
    j = j.replace(needle, icon + needle, 1)
io.open(os.path.join(OUT, "app.js"), "w", encoding="utf-8").write(j)
print("shell written")
