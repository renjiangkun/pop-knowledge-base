# -*- coding: utf-8 -*-
"""Build POP offline knowledge base data for the 美客多-style app shell.

1) fetch the 8 directory trees (us/sea x rules/guide x merchant/creator)
2) flatten into modules -> categories -> articles (with full path)
3) fetch each article detail (plain text) with a resume-able cache
4) emit data/kb-data.js
"""
import concurrent.futures, datetime, hashlib, html, io, json, os, re, subprocess, sys, time, urllib.request
sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "scripts"))
import rich as richconv

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA_DIR = os.path.join(BASE, "data")
CACHE = os.path.join(BASE, "_details_cache.json")
os.makedirs(DATA_DIR, exist_ok=True)

HOST = "https://api16-normal-sg.tiktokshopglobalselling.com"
COMMON = "locale=zh-CN&language=zh&region=CN&aid=6556&app_name=i18n_ecom_shop&device_id=0&device_platform=web"
URL = "https://seller.tiktokshopglobalselling.com/university/essay?knowledge_id={id}&identity=1"

UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36"}

def get_json(url, timeout=40, tries=3):
    last = None
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers=UA)
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return json.loads(r.read().decode("utf-8"))
        except Exception as e:
            last = e
            time.sleep(0.6 * (i + 1))
    raise last

def log(msg):
    line = datetime.datetime.now().strftime("%H:%M:%S") + " " + msg
    print(line)
    with io.open(os.path.join(BASE, "build.log"), "a", encoding="utf-8") as f:
        f.write(line + "\n")

# ---------------- 1) directory trees ----------------
def fetch_tree(reg, cat, role):
    url = (f"{HOST}/api/v1/seller/learning_center/contents/get?category={cat}&role_type={role}"
           f"&only_directory=false&list_contents_number=500&list_contents_limit=500&{COMMON}&pop_region={reg}")
    j = get_json(url)
    node = (j.get("data") or {}).get("contents")
    if not node:
        raise RuntimeError(f"tree failed {reg}/{cat}/{role}: {j.get('code')} {j.get('message')}")
    return node

TREES = {}
for reg in ("us", "sea"):
    for tag, cat, role in [("guide_merchant", 3, 1), ("guide_creator", 3, 2),
                           ("rules_merchant", 2, 1), ("rules_creator", 2, 2)]:
        TREES[reg + "|" + tag] = fetch_tree(reg, cat, role)
        time.sleep(0.05)
log("trees fetched: " + ", ".join(f"{k}={len((v.get('sub_contents') or []))}" for k, v in TREES.items()))

# ---------------- 2) flatten ----------------
MODULES = [
    # key, title, accent, icon, tree roots
    ("us-rules", "美国 · 规则中心", "#F01E45", "240,30,69", "rules",
     [("商家", TREES["us|rules_merchant"]), ("合作机构与达人", TREES["us|rules_creator"])]),
    ("us-guide", "美国 · 功能指南", "#25F4EE", "37,244,238", "guide",
     [("商家", TREES["us|guide_merchant"]), ("合作机构与达人", TREES["us|guide_creator"])]),
    ("sea-rules", "东南亚 · 规则中心", "#FE2C55", "254,44,85", "rules",
     [("商家", TREES["sea|rules_merchant"]), ("合作机构与达人", TREES["sea|rules_creator"])]),
    ("sea-guide", "东南亚 · 功能指南", "#5DFCF6", "93,252,246", "guide",
     [("商家", TREES["sea|guide_merchant"]), ("合作机构与达人", TREES["sea|guide_creator"])]),
]

def walk_leaves(node, path, role_label, acc):
    kids = node.get("sub_contents") or []
    name = (node.get("content_name") or "").strip()
    if not kids:
        acc.append({
            "kid": str(node["content_id"]),
            "title": name,
            "path": list(path),   # role -> group -> sub...
            "role": role_label,
        })
        return
    for k in kids:
        walk_leaves(k, path + [name], role_label, acc)

modules = []
all_articles = []       # flattened, one per module entry
seen_ids = {}           # (reg, kid) -> {plain, ...}

for mid, mname, accent, rgb, icon, roots in MODULES:
    reg = mid.split("-")[0]
    role_type = {}
    cats = {}
    art_list = []
    for role_label, root in roots:
        items = []
        walk_leaves(root, [], role_label, items)
        # dedupe by kid within role
        seen = set()
        for it in items:
            if it["kid"] in seen:
                continue
            seen.add(it["kid"])
            # category = role + group (second element of path), fallback role
            group = it["path"][1] if len(it["path"]) > 1 else it["path"][0]
            cat_name = f"{role_label} · {group}"
            cid = mid + ":" + re.sub(r"[^0-9A-Za-z]+", "-", str(abs(hash(cat_name)) % 10**8))
            cats.setdefault(cat_name, {"id": cid, "name": cat_name, "count": 0})
            cats[cat_name]["count"] += 1
            art_list.append({
                "mid": mid, "kid": it["kid"], "title": it["title"],
                "role": role_label, "path": it["path"],
                "catName": cat_name, "catId": cats[cat_name]["id"],
                "reg": reg, "roleType": 1 if role_label == "商家" else 2,
            })
    total = len(art_list)
    modules.append({
        "id": mid, "name": mname, "icon": icon, "accent": accent, "accentRgb": rgb,
        "description": ("美国市场" if reg == "us" else "东南亚市场") +
                       ("跨境规则中心" if icon == "rules" else "跨境功能指南") +
                       "：商家与合作机构/达人的" + ("合规条文" if icon == "rules" else "操作手册") + "。",
        "categories": [
            {"id": c["id"], "name": c["name"], "count": c["count"], "updatedAt": None}
            for c in sorted(cats.values(), key=lambda x: (-x["count"], x["name"]))
        ],
        "articleCount": total,
        "categoryCount": len(cats),
        "updatedAt": None,
    })
    all_articles.extend(art_list)
    log(f"module {mid}: {total} articles / {len(cats)} categories")

log(f"total articles: {len(all_articles)}")

# ---------------- 3) details (resume cache) ----------------
FULL = "--full" in sys.argv

cache = {}
if os.path.exists(CACHE):
    try:
        cache = json.load(io.open(CACHE, encoding="utf-8"))
    except Exception:
        cache = {}
if FULL:
    cache = {}

def detail_key(reg, kid, role):
    return f"{reg}|{kid}|{role}"

todo = []
seen = set()
for a in all_articles:
    k = detail_key(a["reg"], a["kid"], a["roleType"])
    if k in seen:
        continue
    seen.add(k)
    if k not in cache:
        todo.append((k, a["reg"], a["kid"], a["roleType"]))

log(f"details to fetch: {len(todo)} (cached {len(cache)})")

def fetch_detail(item):
    k, reg, kid, role = item
    url = (f"{HOST}/api/v1/seller/learning_center/knowledge_detail/get?knowledge_id={kid}"
           f"&role_type={role}&pop_region={reg}&{COMMON}")
    try:
        j = get_json(url)
        d = j.get("data") or {}
        kd = d.get("knowledge_detail") or {}
        ck = d.get("cur_knowledge") or {}
        rec = {
            "plain": kd.get("knowledge_plain_content") or "",
            "desc": kd.get("description") or "",
            "name": kd.get("knowledge_name") or "",
            "views": ck.get("views"),
            "modify": ck.get("modify_time"),
            "create": ck.get("create_time"),
            "image": ck.get("image") or "",
        }
        kc = kd.get("knowledge_content")
        if kc:
            try:
                rich_html, _imgs = richconv.rich_to_html(kc)
                rec["rich"] = rich_html
            except Exception as ex:
                rec["rich_error"] = str(ex)
                rec["rich"] = ""
        return k, rec
    except Exception as e:
        return k, {"error": str(e)}

done = 0
lock_step = 0
start = time.time()
with concurrent.futures.ThreadPoolExecutor(max_workers=8) as ex:
    futs = [ex.submit(fetch_detail, it) for it in todo]
    for fut in concurrent.futures.as_completed(futs):
        k, rec = fut.result()
        cache[k] = rec
        done += 1
        if done % 100 == 0:
            json.dump(cache, io.open(CACHE, "w", encoding="utf-8"), ensure_ascii=False)
            log(f"details {done}/{len(todo)}  ({time.time()-start:.0f}s)")
json.dump(cache, io.open(CACHE, "w", encoding="utf-8"), ensure_ascii=False)
log(f"details done: {len(cache)} total in {time.time()-start:.0f}s")

errs = sum(1 for v in cache.values() if "error" in v)
log(f"detail errors: {errs}")

IMG_RE = re.compile(r'<img[^>]+src="([^"]+)"')
all_imgs = set()
rich_ok = 0
for v in cache.values():
    r = v.get("rich") or ""
    if r:
        rich_ok += 1
        all_imgs.update(IMG_RE.findall(r))
log(f"rich html: {rich_ok} articles, unique images: {len(all_imgs)}")
io.open(os.path.join(BASE, "data", "image_urls.json"), "w", encoding="utf-8").write(
    json.dumps(sorted(all_imgs), ensure_ascii=False, indent=0))

# ---------------- 3b) localize images (WebP, resized) ----------------
from PIL import Image  # noqa

IMG_SRC_RE = re.compile(r'<img[^>]+src="([^"]+)"')
IMAGE_DIR = os.path.join(BASE, "assets", "images")
IMAGE_MAP_PATH = os.path.join(DATA_DIR, "image_map.json")
os.makedirs(IMAGE_DIR, exist_ok=True)

img_map = {}
if os.path.exists(IMAGE_MAP_PATH):
    try:
        img_map = json.load(io.open(IMAGE_MAP_PATH, encoding="utf-8"))
    except Exception:
        img_map = {}

def img_filename(src):
    return hashlib.sha1(src.encode("utf-8")).hexdigest()[:20] + ".webp"

all_srcs = set()
for rec in cache.values():
    r = rec.get("rich") or ""
    if r:
        all_srcs.update(IMG_SRC_RE.findall(r))

FAILED_PATH = os.path.join(DATA_DIR, "image_failed.json")
failed_imgs = set()
if os.path.exists(FAILED_PATH):
    try:
        failed_imgs = set(json.load(io.open(FAILED_PATH, encoding="utf-8")))
    except Exception:
        failed_imgs = set()

pending_imgs = []
for src in all_srcs:
    fn = img_filename(src)
    local = os.path.join(IMAGE_DIR, fn)
    if src in img_map and os.path.exists(os.path.join(BASE, img_map[src])):
        continue
    if os.path.exists(local) and os.path.getsize(local) > 0:
        img_map[src] = "assets/images/" + fn
    elif src in failed_imgs or src.startswith("data:"):
        continue
    else:
        pending_imgs.append(src)

log(f"images: total={len(all_srcs)} mapped={len(img_map)} to_download={len(pending_imgs)}")

def _fetch_img(src):
    try:
        url = html.unescape(src)
        req = urllib.request.Request(url, headers={"User-Agent": UA["User-Agent"]})
        data = urllib.request.urlopen(req, timeout=45).read()
        im = Image.open(io.BytesIO(data))
        if im.mode in ("P", "LA"):
            im = im.convert("RGBA")
        if im.mode not in ("RGB", "RGBA"):
            im = im.convert("RGB")
        w, h = im.size
        if w > 900:
            im = im.resize((900, max(1, int(h * 900.0 / w))), Image.LANCZOS)
        out = io.BytesIO()
        im.save(out, "WEBP", quality=70, method=4)
        with open(os.path.join(IMAGE_DIR, img_filename(src)), "wb") as f:
            f.write(out.getvalue())
        return src, True
    except Exception as ex:
        return src, False

if pending_imgs:
    img_ok = 0
    img_fail = 0
    t0 = time.time()
    with concurrent.futures.ThreadPoolExecutor(max_workers=12) as ex:
        futs = [ex.submit(_fetch_img, s0) for s0 in pending_imgs]
        for fut in concurrent.futures.as_completed(futs):
            src, good = fut.result()
            if good:
                img_map[src] = "assets/images/" + img_filename(src)
                img_ok += 1
            else:
                img_fail += 1
                failed_imgs.add(src)
                img_map.pop(src, None)
            if (img_ok + img_fail) % 500 == 0:
                log(f"images {img_ok + img_fail}/{len(pending_imgs)} ok={img_ok} fail={img_fail} ({time.time()-t0:.0f}s)")
                json.dump(img_map, io.open(IMAGE_MAP_PATH, "w", encoding="utf-8"), ensure_ascii=False)
    log(f"images downloaded ok={img_ok} fail={img_fail} in {time.time()-t0:.0f}s")

json.dump(img_map, io.open(IMAGE_MAP_PATH, "w", encoding="utf-8"), ensure_ascii=False)
json.dump(sorted(failed_imgs), io.open(FAILED_PATH, "w", encoding="utf-8"), ensure_ascii=False)
img_alias = {}
for src, rel in img_map.items():
    img_alias[src] = rel

def apply_img_map(html_text):
    if not html_text:
        return html_text
    def _rep(m):
        old = m.group(1)
        nu = img_alias.get(old, old)
        return m.group(0).replace('src="' + old + '"', 'src="' + nu + '"', 1)
    return IMG_SRC_RE.sub(_rep, html_text)

# ---------------- 4) build articles ----------------
BAD_LINES = {"摘要", "摘要：", "摘要:", "摘要 :"}

def plain_to_html(text):
    parts = []
    for ln in text.replace("\r", "").split("\n"):
        s = ln.strip()
        if not s or s == "*" or s in BAD_LINES:
            continue
        parts.append("<p>" + html.escape(s) + "</p>")
    return "\n".join(parts)

def clean_summary(desc, plain):
    d = (desc or "").strip()
    if d in BAD_LINES or len(d) < 4:
        for ln in (plain or "").split("\n"):
            s = ln.strip()
            if not s or s in BAD_LINES or s == "*":
                continue
            return s[:120]
        return "（该文章正文暂未离线，请点击下方查看官网原文）"
    return d

def strip_tags(s):
    return re.sub(r"<[^>]+>", " ", s or "")

THUMB_DIR = os.path.join(BASE, "assets", "thumbs")
os.makedirs(THUMB_DIR, exist_ok=True)

def make_thumb(rel_src):
    """first in-article image -> small preview thumbnail for the listing cards"""
    name = os.path.basename(rel_src)
    out_rel = "assets/thumbs/" + name
    out_abs = os.path.join(BASE, out_rel)
    if os.path.exists(out_abs) and os.path.getsize(out_abs) > 0:
        return out_rel
    try:
        im = Image.open(os.path.join(BASE, rel_src))
        w, h = im.size
        if w > 480:
            im = im.resize((480, max(1, int(h * 480.0 / w))), Image.LANCZOS)
        im.save(out_abs, "WEBP", quality=68, method=4)
        return out_rel
    except Exception:
        return rel_src

articles = []
now_iso = datetime.datetime.now().isoformat(timespec="seconds")
for a in all_articles:
    k = detail_key(a["reg"], a["kid"], a["roleType"])
    rec = cache.get(k) or {}
    plain = rec.get("plain") or ""
    rich = rec.get("rich") or ""
    if rich:
        content = apply_img_map(rich)
    else:
        content = plain_to_html(plain) if plain else '<p class="kb-empty-body">该文章正文暂无法离线提取，请点击下方「查看官网原文」在线查看。</p>'
    word_count = len(re.sub(r"\s+", "", plain))
    ts = rec.get("modify") or rec.get("create")
    if ts:
        ts = int(ts)
        if ts < 10 ** 11:      # API returns seconds
            ts *= 1000
        dt = datetime.datetime.fromtimestamp(ts / 1000)
    else:
        dt = datetime.datetime.now()
    date = dt.strftime("%Y-%m-%d")
    summary = clean_summary(rec.get("desc"), plain)
    _m = re.search(r'<img[^>]+src="(assets/images/[^"]+)"', content)
    cover = make_thumb(_m.group(1)) if _m else ""
    article = {
        "id": a["mid"] + ":" + a["kid"],
        "title": rec.get("name") or a["title"],
        "summary": summary,
        "originalSummary": summary,
        "date": date,
        "dateTime": dt.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "views": rec.get("views") or 0,
        "readMinutes": max(1, round(word_count / 400)),
        "wordCount": word_count,
        "moduleId": a["mid"],
        "categoryId": a["catId"],
        "categoryName": a["catName"],
        "cover": cover,
        "content": content,
        "toc": [],
        "videos": [],
        "attachments": [],
        "imageCount": content.count("<img"),
        "searchText": " ".join([rec.get("name") or a["title"], summary, a["catName"],
                                " ".join(a["path"]), strip_tags(content)]),
        "sourceUrl": URL.format(id=a["kid"]),
        "hasBody": bool(content),
        "pathLabel": " / ".join(a["path"]),
    }
    articles.append(article)

# module / category updatedAt from articles
from collections import defaultdict
mod_max = defaultdict(str)
cat_max = defaultdict(str)
for art in articles:
    if art["date"] > mod_max[art["moduleId"]]:
        mod_max[art["moduleId"]] = art["date"]
    if art["date"] > cat_max[art["categoryId"]]:
        cat_max[art["categoryId"]] = art["date"]
for m in modules:
    m["updatedAt"] = mod_max.get(m["id"]) or None
    for c in m["categories"]:
        c["updatedAt"] = cat_max.get(c["id"]) or None

total_words = sum(a["wordCount"] for a in articles)
sync_time_str = datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
kb = {
    "meta": {
        "title": "TikTok Shop POP 知识库 · 离线知识库",
        "version": "1.0.0",
        "source": "https://seller.tiktokshopglobalselling.com/university",
        "sourceName": "TikTok Shop 跨境学习中心",
        "generatedAt": now_iso,
        "generatedDate": datetime.date.today().isoformat(),
        "fetchedAt": now_iso,
        "syncTime": sync_time_str,
        "excluded": [],
        "notice": "内容整理自 TikTok Shop 跨境学习中心公开页面（美国/东南亚 · 规则中心与功能指南），版权归 TikTok Shop 所有，仅供离线学习与内部参考。",
        "videoNote": "",
        "stats": {
            "articles": len(articles),
            "categories": sum(m["categoryCount"] for m in modules),
            "modules": len(modules),
            "images": len(img_map), "videos": 0, "attachments": 0,
            "words": total_words,
        },
    },
    "modules": modules,
    "articles": articles,
}

out = os.path.join(DATA_DIR, "kb-data.js")
js = "window.__ML_KB__ = " + json.dumps(kb, ensure_ascii=False) + ";\n"
io.open(out, "w", encoding="utf-8").write(js)
log(f"kb-data.js written: {len(js)} chars, articles={len(articles)} words={total_words}")

# sync info for the launcher / daily task
info = {
    "sync_time": sync_time_str,
    "date": datetime.date.today().isoformat(),
    "mode": "full" if FULL else "incremental",
    "articles": len(articles),
    "categories": sum(m["categoryCount"] for m in modules),
    "words": total_words,
    "new_details": len(todo),
}
io.open(os.path.join(DATA_DIR, "sync_info.json"), "w", encoding="utf-8").write(
    json.dumps(info, ensure_ascii=False, indent=1))


# ---------------- optional: open the app window (used by the launcher exe) ----------------
def open_app_window():
    url = "file:///" + os.path.join(BASE, "index.html").replace("\\", "/")
    from urllib.parse import quote
    url = "file:///" + quote(os.path.join(BASE, "index.html").replace("\\", "/"))
    prof = os.path.join(BASE, "profile")
    cands = [
        os.path.join(os.environ.get("ProgramFiles", r"C:\Program Files"), r"Google\Chrome\Application\chrome.exe"),
        os.path.join(os.environ.get("ProgramFiles(x86)", r"C:\Program Files (x86)"), r"Microsoft\Edge\Application\msedge.exe"),
        os.path.join(os.environ.get("ProgramFiles", r"C:\Program Files"), r"Microsoft\Edge\Application\msedge.exe"),
    ]
    for b in cands:
        if os.path.exists(b):
            args = [b, "--app=" + url, "--user-data-dir=" + prof, "--no-first-run", "--window-size=1360,900"]
            subprocess.Popen(args, close_fds=True)
            log("app window opened via " + b)
            return True
    log("no supported browser found for app window")
    return False

if "--open" in sys.argv:
    try:
        open_app_window()
    except Exception as e:
        log("open failed: " + str(e))
