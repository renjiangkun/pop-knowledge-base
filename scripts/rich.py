# -*- coding: utf-8 -*-
"""Convert TikTok Shop learning-center Quill multi-delta JSON -> clean HTML.

Structure (discovered):
  knowledge_content = {"version":2, "deltas": {key: {"ops":[...]}}, "attachments":[]}
  - text op:      {"insert": "text", "attributes": {...inline...}}
  - block marker: {"insert": "*", "attributes": {"lmkr":"1", "heading":"h2"|"list":"bullet1"|"blockquote":"true"|"align":"center"}}
  - image:        {"insert": " ", "attributes": {"image":"true", "fileSrc": url}}
  - table:        {"insert": "*", "attributes": {"aceTable":"<rowDeltaId> <colDeltaId>"}}
                  rows delta insert {id}; cols delta insert {id}; cell delta key = "x"+rowid+"x"+colid
  - expand zone:  {"insert": " ", "attributes": {"type":"expand", "title": "..._title", "content": "..._content"}}
  - horizontal:   {"attributes": {"horizontal-line":"true"}}
"""
import html as _html
import json
import re


def esc(s):
    return _html.escape(s, quote=True)


def _truthy(v):
    return v is True or str(v).lower() in ("true", "1")


BLOCK_KEYS = ("heading", "list", "blockquote", "align", "aceTable", "horizontal-line", "type", "title", "content")


def _inline(text, a):
    h = esc(text)
    if not a:
        return h
    if _truthy(a.get("bold")) or _truthy(a.get("fontweight") and False):
        h = "<strong>" + h + "</strong>"
    if _truthy(a.get("italic")):
        h = "<em>" + h + "</em>"
    if _truthy(a.get("underline")):
        h = "<u>" + h + "</u>"
    if _truthy(a.get("strikethrough")):
        h = "<s>" + h + "</s>"
    if _truthy(a.get("code")):
        h = "<code>" + h + "</code>"
    if a.get("hyperlink"):
        href = ""
        try:
            j = json.loads(a["hyperlink"])
            href = j.get("href") or ""
        except Exception:
            href = ""
        if href:
            h = '<a href="' + esc(href) + '" target="_blank" rel="noopener noreferrer">' + h + "</a>"
    return h


def _img_html(a, img_map=None):
    src = a.get("fileSrc") or a.get("src") or ""
    if not src:
        return ""
    if img_map and src in img_map:
        src = img_map[src]
    return '<img class="kb-img" src="' + esc(src) + '" alt="" loading="lazy" decoding="async">'


def _text_of(ops):
    out = []
    for op in ops:
        ins = op.get("insert")
        if isinstance(ins, str):
            out.append(ins)
    return "".join(out)


def _table_html(deltas, spec, img_map, depth):
    parts = spec.split()
    if len(parts) != 2:
        return ""
    rid, cid = parts
    rv = deltas.get(rid) or {}
    cv = deltas.get(cid) or {}
    rows = [op.get("insert", {}).get("id") for op in rv.get("ops", []) if isinstance(op.get("insert"), dict)]
    cols = [op.get("insert", {}).get("id") for op in cv.get("ops", []) if isinstance(op.get("insert"), dict)]
    rows = [r for r in rows if r]
    cols = [c for c in cols if c]
    if not rows or not cols:
        return ""
    nr, nc = len(rows), len(cols)

    row_ids = []
    for op in rv.get("ops", []):
        if isinstance(op.get("insert"), dict):
            s = (op.get("attributes") or {}).get("mergeCellID") or ""
            row_ids.append([x for x in s.split(",") if x])
    col_ids = []
    for op in cv.get("ops", []):
        if isinstance(op.get("insert"), dict):
            s = (op.get("attributes") or {}).get("mergeCellID") or ""
            col_ids.append([x for x in s.split(",") if x])
    row_ids = row_ids[:nr]
    col_ids = col_ids[:nc]
    while len(row_ids) < nr:
        row_ids.append([])
    while len(col_ids) < nc:
        col_ids.append([])

    # assign a merge-group id for every cell
    cell_id = [[None] * nc for _ in range(nr)]
    for c in range(nc):
        seq = col_ids[c]
        idx = 0
        for r in range(nr):
            ids = row_ids[r]
            cur = seq[idx] if idx < len(seq) else None
            if cur is not None and cur in ids:
                cell_id[r][c] = cur
            else:
                nxt = None
                for k in range(idx + 1, len(seq)):
                    if seq[k] in ids:
                        nxt = k
                        break
                if nxt is not None:
                    idx = nxt
                    cell_id[r][c] = seq[idx]
                else:
                    cell_id[r][c] = ids[-1] if ids else None

    # bounding boxes for merge groups
    groups = {}
    for r in range(nr):
        for c in range(nc):
            gid = cell_id[r][c]
            if gid is None:
                continue
            g = groups.get(gid)
            if g is None:
                groups[gid] = [r, r, c, c]
            else:
                g[0] = min(g[0], r); g[1] = max(g[1], r)
                g[2] = min(g[2], c); g[3] = max(g[3], c)

    trs = []
    for r in range(nr):
        tds = []
        for c in range(nc):
            gid = cell_id[r][c]
            g = groups.get(gid) if gid is not None else None
            if g is not None and (g[0] != r or g[2] != c):
                continue  # covered by a merged cell
            span = ""
            if g is not None:
                rs = g[1] - g[0] + 1
                cs = g[3] - g[2] + 1
                if rs > 1:
                    span += ' rowspan="%d"' % rs
                if cs > 1:
                    span += ' colspan="%d"' % cs
            key = "x" + rows[r] + "x" + cols[c]
            v = deltas.get(key) or {}
            ops = v.get("ops") or []
            inner = _ops_to_html(ops, deltas, img_map, depth + 1)
            tds.append("<td" + span + ">" + inner + "</td>")
        trs.append("<tr>" + "".join(tds) + "</tr>")
    return '<div class="kb-table-wrap"><table class="kb-table"><tbody>' + "".join(trs) + "</tbody></table></div>"


def _ops_to_html(ops, deltas, img_map=None, depth=0):
    if depth > 6:
        return ""
    out = []
    line = []          # inline html fragments of current block
    block_attrs = {}   # block attributes for the current line
    list_stack = []    # [(tag, level)]
    has_image_only = [False]

    def close_lists():
        while list_stack:
            out.append("</" + list_stack[-1][0] + ">")
            list_stack.pop()

    def flush():
        nonlocal line, block_attrs
        content = "".join(line).strip()
        ba = block_attrs or {}
        block_attrs = {}
        if not content:
            line = []
            return
        heading = ba.get("heading")
        if heading:
            close_lists()
            tag = str(heading).lower()
            if tag not in ("h1", "h2", "h3", "h4", "h5", "h6"):
                tag = "h3"
            out.append("<" + tag + ">" + content + "</" + tag + ">")
            line = []
            return
        list_kind = ba.get("list")
        if list_kind:
            m = re.search(r"(\d+)$", str(list_kind))
            lvl = int(m.group(1)) if m else 1
            tag = "ol" if str(list_kind).lower().startswith("number") else "ul"
            while list_stack and list_stack[-1][1] > lvl:
                out.append("</" + list_stack[-1][0] + ">")
                list_stack.pop()
            if list_stack and list_stack[-1][1] == lvl and list_stack[-1][0] != tag:
                out.append("</" + list_stack[-1][0] + ">")
                list_stack.pop()
            if not list_stack or list_stack[-1][1] < lvl:
                out.append("<" + tag + ' class="kb-list lv' + str(lvl) + '">')
                list_stack.append((tag, lvl))
            out.append("<li>" + content + "</li>")
            line = []
            return
        close_lists()
        if _truthy(ba.get("blockquote")):
            out.append("<blockquote>" + content + "</blockquote>")
            line = []
            return
        align = ba.get("align")
        style = ""
        if align and str(align).lower() in ("center", "right", "left"):
            style = ' style="text-align:' + str(align).lower() + '"'
        if has_image_only[0] and "<img" in content and "<a " not in content and "<strong" not in content:
            out.append('<figure class="kb-figure">' + content + "</figure>")
        else:
            out.append("<p" + style + ">" + content + "</p>")
        has_image_only[0] = False
        line = []

    for op in ops:
        if not isinstance(op, dict):
            continue
        a = op.get("attributes") or {}
        ins = op.get("insert")

        # block-start marker
        if _truthy(a.get("lmkr")):
            if line and "".join(line).strip():
                flush()
            block_attrs = a
            continue

        if isinstance(ins, str):
            if _truthy(a.get("image")) or (a.get("fileType") == "image" and (a.get("fileSrc") or a.get("src"))):
                html_img = _img_html(a, img_map)
                if html_img:
                    if not line:
                        has_image_only[0] = True
                    line.append(html_img)
                continue
            if a.get("aceTable"):
                close_lists()
                flush()
                out.append(_table_html(deltas, a["aceTable"], img_map, depth))
                continue
            if str(a.get("type", "")).lower() == "expand" and a.get("title") and a.get("content"):
                close_lists()
                flush()
                tv = deltas.get(a["title"]) or {}
                cv = deltas.get(a["content"]) or {}
                title_txt = re.sub(r"\s+", " ", _text_of(tv.get("ops") or [])).strip()
                # title may itself use zones... fall back to plain text
                body = _ops_to_html(cv.get("ops") or [], deltas, img_map, depth + 1)
                out.append(
                    '<details class="kb-zone" open><summary>' + esc(title_txt) + "</summary>"
                    '<div class="kb-zone-body">' + body + "</div></details>"
                )
                continue
            if _truthy(a.get("horizontal-line")):
                close_lists()
                flush()
                out.append("<hr>")
                continue
            if not ins:
                continue

            # text op; could contain newlines
            parts = ins.split("\n")
            for idx, part in enumerate(parts):
                if part:
                    line.append(_inline(part, a))
                if idx < len(parts) - 1:
                    flush()
            # block-level attrs carried directly on a text op
            if not block_attrs:
                for k in ("heading", "list", "blockquote", "align"):
                    if k in a and a[k]:
                        block_attrs = a
                        break
            continue

        if isinstance(ins, dict):
            # embedded object (image/table etc.)
            if "id" in ins:
                # row/col descriptors inside table deltas - ignore
                continue
            continue

    flush()
    close_lists()
    return "".join(out)


def rich_to_html(knowledge_content):
    """knowledge_content: the parsed JSON object (dict) or its JSON string."""
    if isinstance(knowledge_content, str):
        try:
            knowledge_content = json.loads(knowledge_content)
        except Exception:
            return "", []
    if not isinstance(knowledge_content, dict):
        return "", []
    deltas = knowledge_content.get("deltas") or {}
    main = deltas.get("0") or {}
    ops = main.get("ops") or []
    html_out = _ops_to_html(ops, deltas)
    images = re.findall(r'<img[^>]+src="([^"]+)"', html_out)
    return html_out, images


def plain_of_html(html_text):
    t = re.sub(r"<[^>]+>", " ", html_text or "")
    return re.sub(r"\s+", " ", _html.unescape(t)).strip()
