/* global window, document, localStorage */
(function () {
  "use strict";

  var KB = window.__ML_KB__;
  var $ = function (selector, root) {
    return (root || document).querySelector(selector);
  };
  var $$ = function (selector, root) {
    return Array.prototype.slice.call((root || document).querySelectorAll(selector));
  };

  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }

  var ICONS = {
    arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    arrowLeft: '<path d="M19 12H5M11 18l-6-6 6-6"/>',
    external:
      '<path d="M14 4h6v6"/><path d="M20 4 11 13"/><path d="M10 5H5a1 1 0 0 0-1 1v13a1 1 0 0 0 1 1h13a1 1 0 0 0 1-1v-5"/>',
    eye: '<path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z"/><circle cx="12" cy="12" r="2.6"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.2 2"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>',
    file: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Z"/><path d="M14 3v5h5M9 13h6M9 17h6"/>',
    play: '<circle cx="12" cy="12" r="9"/><path d="M10 8.5 16 12l-6 3.5v-7Z"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    rules:
      '<path d="M12 3 4 5.5v6c0 4.6 3.4 7.9 8 9 4.6-1.1 8-4.4 8-9v-6L12 3Z"/><path d="m9 12 2 2 4-4"/>',
    guide:
      '<path d="M12 6.5C10.7 5.2 8.9 4.5 7 4.5H3v14h4c1.9 0 3.7.7 5 2 1.3-1.3 3.1-2 5-2h4v-14h-4c-1.9 0-3.7.7-5 2Z"/><path d="M12 6.5v14"/>',
    platform:
      '<path d="M3 10v4a1 1 0 0 0 1 1h2l4 4V5L6 9H4a1 1 0 0 0-1 1Z"/><path d="M14 8a5 5 0 0 1 0 8M17 5a9 9 0 0 1 0 14"/>',
    insight:
      '<path d="M4 17 10 11l4 4 6-8"/><path d="M15 7h5v5"/>',
    map:
      '<circle cx="6" cy="12" r="2.4"/><circle cx="18" cy="6" r="2.4"/><circle cx="18" cy="18" r="2.4"/><path d="M8.2 11.1 15.7 7M8.2 12.9l7.5 4"/>',
  };

  function ico(name) {
    return (
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" ' +
      'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
      (ICONS[name] || "") +
      "</svg>"
    );
  }

  function fatal(message) {
    var view = $("#view");
    if (!view) return;
    view.innerHTML =
      '<section class="view"><div class="empty-state"><span class="empty-icon">' +
      ico("search") +
      '</span><h2>离线知识库暂时无法加载</h2><p>' +
      esc(message) +
      "</p></div></section>";
  }

  if (
    !KB ||
    !Array.isArray(KB.articles) ||
    !Array.isArray(KB.modules) ||
    !KB.meta
  ) {
    fatal("没有找到知识库数据文件 data/kb-data.js。请确认整个文件夹完整解压，并保持 index.html 与 data 目录在同一级。");
    return;
  }

  var MODULE_MAP = {};
  var CATEGORY_MAP = {};
  var ARTICLE_MAP = {};
  KB.modules.forEach(function (module) {
    MODULE_MAP[module.id] = module;
    (module.categories || []).forEach(function (category) {
      CATEGORY_MAP[category.id] = { category: category, module: module };
    });
  });
  KB.articles.forEach(function (article) {
    ARTICLE_MAP[article.id] = article;
    article._title = String(article.title || "").toLowerCase();
    article._summary = String(article.summary || "").toLowerCase();
  });

  // ---- 懒加载：正文按模块拆分在 data/content-<moduleId>.js ----
  var contentState = {};
  var contentWaiters = {};
  var searchIndexReady = false;
  var allContentLoading = false;

  function loadingView(message) {
    return (
      '<section class="view"><div class="empty-state"><span class="empty-icon">' +
      ico("search") +
      "</span><h2>" +
      esc(message) +
      "</h2><p>首次打开需要下载这部分内容，之后会缓存在本机，下次秒开。</p></div></section>"
    );
  }

  function attachModuleContent(moduleId) {
    var pack = window.__POP_CONTENT__ && window.__POP_CONTENT__[moduleId];
    if (!pack) return false;
    KB.articles.forEach(function (article) {
      if (article.moduleId === moduleId && !article.content) {
        article.content = pack[article.id] || "";
      }
    });
    return true;
  }

  function loadModuleContent(moduleId, done) {
    if (contentState[moduleId] === "loaded") { if (done) done(null); return; }
    if (contentWaiters[moduleId]) { if (done) contentWaiters[moduleId].push(done); return; }
    contentWaiters[moduleId] = done ? [done] : [];
    contentState[moduleId] = "loading";
    var script = document.createElement("script");
    script.src = "data/content-" + encodeURIComponent(moduleId) + ".js";
    script.onload = function () {
      var ok = attachModuleContent(moduleId);
      contentState[moduleId] = ok ? "loaded" : "error";
      var cbs = contentWaiters[moduleId] || [];
      contentWaiters[moduleId] = null;
      cbs.forEach(function (cb) { try { cb(ok ? null : new Error("content missing")); } catch (e) {} });
    };
    script.onerror = function () {
      contentState[moduleId] = "error";
      var cbs = contentWaiters[moduleId] || [];
      contentWaiters[moduleId] = null;
      cbs.forEach(function (cb) { try { cb(new Error("content load failed")); } catch (e) {} });
    };
    document.head.appendChild(script);
  }

  function allContentLoaded() {
    return KB.modules.every(function (m) { return contentState[m.id] === "loaded"; });
  }

  function loadAllContent(done) {
    var ids = KB.modules.map(function (m) { return m.id; });
    var remain = ids.length, firstErr = null;
    ids.forEach(function (id) {
      loadModuleContent(id, function (err) {
        if (err && !firstErr) firstErr = err;
        remain -= 1;
        if (remain === 0) done(firstErr);
      });
    });
  }

  function htmlToText(html) {
    return String(html || "")
      .replace(/<[^>]*>/g, " ")
      .replace(/&nbsp;/g, " ")
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/\s+/g, " ")
      .trim();
  }

  function ensureSearchIndex() {
    if (searchIndexReady) return;
    KB.articles.forEach(function (article) {
      if (article._hay !== undefined) return;
      var st = article.searchText || htmlToText(article.content || "");
      article.searchText = st;
      article._body = st.toLowerCase();
      article._hay = [
        article.title,
        article.summary,
        article.categoryName,
        MODULE_MAP[article.moduleId] ? MODULE_MAP[article.moduleId].name : "",
        st,
      ].join("\n").toLowerCase();
    });
    searchIndexReady = true;
  }

  var state = {
    route: null,
    fontScale: loadFontScale(),
    lastFocusBeforeLightbox: null,
  };

  function loadFontScale() {
    try {
      var raw = parseFloat(localStorage.getItem("pop-kb-font-scale"));
      if (isFinite(raw) && raw >= 0.9 && raw <= 1.2) return raw;
    } catch (error) {
      /* file:// origins may not allow localStorage in some browsers */
    }
    return 1;
  }

  function saveFontScale(value) {
    try {
      localStorage.setItem("pop-kb-font-scale", String(value));
    } catch (error) {
      /* ignore */
    }
  }

  function applyFontScale() {
    document.documentElement.style.setProperty("--article-scale", String(state.fontScale));
    $$(".font-btn").forEach(function (button) {
      var dir = button.getAttribute("data-font");
      var next = state.fontScale + (dir === "inc" ? 0.05 : -0.05);
      button.disabled = next < 0.895 || next > 1.205;
    });
  }

  function accentStyle(module) {
    return "--accent:" + module.accent + ";--accent-rgb:" + module.accentRgb;
  }

  function accentStyleForArticle(article) {
    var module = MODULE_MAP[article.moduleId];
    return module ? accentStyle(module) : "";
  }

  function num(value) {
    var n = Number(value || 0);
    try {
      return n.toLocaleString("zh-CN");
    } catch (error) {
      return String(n);
    }
  }

  function prettyDate(value) {
    return String(value || "").replace(/-/g, ".");
  }

  function moduleHash(moduleId, categoryId, sort) {
    var params = [];
    if (categoryId) params.push("cat=" + encodeURIComponent(categoryId));
    if (sort && sort !== "latest") params.push("sort=" + encodeURIComponent(sort));
    return "#/module/" + encodeURIComponent(moduleId) + (params.length ? "?" + params.join("&") : "");
  }

  function searchHash(query, moduleId) {
    var params = ["q=" + encodeURIComponent(query || "")];
    if (moduleId && moduleId !== "all") params.push("module=" + encodeURIComponent(moduleId));
    return "#/search?" + params.join("&");
  }

  function articleHash(id) {
    return "#/article/" + encodeURIComponent(id);
  }

  function parseRoute() {
    var raw = (location.hash || "").replace(/^#\/?/, "");
    if (!raw) return { name: "home" };
    var queryIndex = raw.indexOf("?");
    var pathPart = queryIndex === -1 ? raw : raw.slice(0, queryIndex);
    var queryPart = queryIndex === -1 ? "" : raw.slice(queryIndex + 1);
    var params = {};
    try {
      new URLSearchParams(queryPart).forEach(function (value, key) {
        params[key] = value;
      });
    } catch (error) {
      /* ignore malformed query strings */
    }
    var parts = pathPart.split("/").filter(Boolean).map(function (part) {
      try {
        return decodeURIComponent(part);
      } catch (error) {
        return part;
      }
    });

    if (parts[0] === "module" && parts[1] && MODULE_MAP[parts[1]]) {
      var module = MODULE_MAP[parts[1]];
      var cat = params.cat && CATEGORY_MAP[params.cat] && CATEGORY_MAP[params.cat].module.id === module.id
        ? params.cat
        : null;
      var sort = ["latest", "views", "title"].indexOf(params.sort) !== -1 ? params.sort : "latest";
      return { name: "module", moduleId: module.id, cat: cat, sort: sort };
    }
    if (parts[0] === "article") {
      return { name: "article", id: parts[1] || "" };
    }
    if (parts[0] === "search") {
      return {
        name: "search",
        q: params.q || "",
        module: MODULE_MAP[params.module] ? params.module : "all",
      };
    }
    return { name: "home" };
  }

  function sortArticles(list, sort) {
    var result = list.slice();
    if (sort === "views") {
      result.sort(function (a, b) {
        return Number(b.views || 0) - Number(a.views || 0) || String(b.dateTime).localeCompare(String(a.dateTime));
      });
    } else if (sort === "title") {
      result.sort(function (a, b) {
        return String(a.title || "").localeCompare(String(b.title || ""), "zh-CN");
      });
    } else {
      result.sort(function (a, b) {
        return String(b.dateTime || "").localeCompare(String(a.dateTime || ""));
      });
    }
    return result;
  }

  function tokenize(query) {
    var seen = {};
    return String(query || "")
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .filter(function (token) {
        if (!token || seen[token]) return false;
        seen[token] = true;
        return true;
      });
  }

  function escapeRegExp(value) {
    return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  function highlight(text, tokens) {
    var safe = String(text == null ? "" : text);
    if (!tokens.length) return esc(safe);
    var ordered = tokens.slice().sort(function (a, b) {
      return b.length - a.length;
    });
    var re = new RegExp(ordered.map(escapeRegExp).join("|"), "gi");
    var out = "";
    var last = 0;
    var match;
    while ((match = re.exec(safe))) {
      if (match.index > last) out += esc(safe.slice(last, match.index));
      out += "<mark>" + esc(match[0]) + "</mark>";
      last = match.index + match[0].length;
      if (match.index === re.lastIndex) re.lastIndex += 1;
    }
    out += esc(safe.slice(last));
    return out;
  }

  function countOccurrences(haystack, needle) {
    if (!needle) return 0;
    var count = 0;
    var index = 0;
    while ((index = haystack.indexOf(needle, index)) !== -1) {
      count += 1;
      index += needle.length;
    }
    return count;
  }

  function makeSnippet(article, tokens) {
    var text = String(article.searchText || "");
    var lower = text.toLowerCase();
    var index = -1;
    tokens.forEach(function (token) {
      var found = lower.indexOf(token);
      if (found !== -1 && (index === -1 || found < index)) index = found;
    });
    if (index === -1) return article.summary || "";
    var start = Math.max(0, index - 52);
    var end = Math.min(text.length, index + 138);
    return (
      (start > 0 ? "…" : "") +
      text.slice(start, end).replace(/\s+/g, " ").trim() +
      (end < text.length ? "…" : "")
    );
  }

  function searchArticles(query, restrictedModule, tokens) {
    var terms = tokens || tokenize(query);
    if (!terms.length) return [];
    ensureSearchIndex();
    var results = [];
    KB.articles.forEach(function (article) {
      if (restrictedModule && restrictedModule !== "all" && article.moduleId !== restrictedModule) return;
      var matched = terms.every(function (token) {
        return article._hay.indexOf(token) !== -1;
      });
      if (!matched) return;
      var title = article._title;
      var summary = article._summary;
      var category = (article.categoryName + " " + (MODULE_MAP[article.moduleId] ? MODULE_MAP[article.moduleId].name : "")).toLowerCase();
      var score = 0;
      terms.forEach(function (token) {
        score += countOccurrences(title, token) * 120;
        score += countOccurrences(summary, token) * 30;
        score += countOccurrences(category, token) * 15;
        score += Math.min(countOccurrences(article._body, token), 80) * 2;
        if (title.indexOf(token) === 0) score += 50;
      });
      var recency = Date.parse(article.dateTime || "") || 0;
      score += recency / 1e15;
      results.push({
        article: article,
        score: score,
        snippet: makeSnippet(article, terms),
      });
    });
    results.sort(function (a, b) {
      return b.score - a.score || String(b.article.dateTime).localeCompare(String(a.article.dateTime));
    });
    return results;
  }

  function footerHtml() {
    var stats = KB.meta.stats || {};
    return (
      '<footer class="site-footer">' +
      '<img class="footer-mark" src="assets/logo.png" alt="">' +
      "<div>" +
      "<p>内容整理自 <a href=\"" +
      esc(KB.meta.source) +
      '" target="_blank" rel="noopener noreferrer">TikTok Shop 跨境学习中心</a>，内容供离线学习与内部参考。</p>' +
      '<p class="footer-meta">离线构建 ' +
      esc(KB.meta.generatedDate) +
      " · " +
      num(stats.articles) +
      " 篇文章 · " +
      num(stats.categories) +
      " 个分类 · 数据来自 TikTok Shop 跨境学习中心" +
      "</p>" +
      "</div>" +
      "</footer>"
    );
  }

  function articleCard(article) {
    var module = MODULE_MAP[article.moduleId];
    if (!module) return "";
    var cover = article.cover
      ? '<img src="' + esc(article.cover) + '" alt="" loading="lazy" decoding="async">'
      : '<span class="cover-placeholder" aria-hidden="true">' + esc(String(module.name).slice(0, 2)) + "</span>";
    return (
      '<article class="article-card" style="' +
      accentStyle(module) +
      '">' +
      '<a class="article-card-link" href="' +
      articleHash(article.id) +
      '" aria-label="阅读：' +
      esc(article.title) +
      '">' +
      '<div class="card-cover">' +
      cover +
      '<span class="card-cat">' +
      esc(article.categoryName) +
      "</span>" +
      "</div>" +
      '<div class="card-body">' +
      '<div class="card-meta"><time datetime="' +
      esc(article.date) +
      '">' +
      prettyDate(article.date) +
      '</time><span class="meta-dot" aria-hidden="true"></span><span>' +
      num(article.readMinutes) +
      " 分钟</span></div>" +
      "<h3>" +
      esc(article.title) +
      "</h3>" +
      '<p class="card-summary">' +
      esc(article.summary) +
      "</p>" +
      '<div class="card-foot">' +
      '<span class="card-views">' +
      ico("eye") +
      num(article.views) +
      "</span>" +
      '<span class="card-more">阅读全文' +
      ico("arrow") +
      "</span>" +
      "</div>" +
      "</div>" +
      "</a>" +
      "</article>"
    );
  }

  function mapModuleHtml(module) {
    var categories = module.categories || [];
    return (
      '<div class="map-branch" style="' +
      accentStyle(module) +
      '">' +
      '<a class="map-module" href="#/module/' +
      encodeURIComponent(module.id) +
      '" data-map-node="module-' +
      esc(module.id) +
      '">' +
      '<span class="map-module-icon">' +
      ico(module.icon) +
      "</span>" +
      '<span class="map-module-copy"><strong>' +
      esc(module.name) +
      "</strong><span>" +
      num(module.articleCount) +
      " 篇 · " +
      num(module.categoryCount) +
      " 个分类</span></span>" +
      '<span class="map-module-arrow">' +
      ico("arrow") +
      "</span>" +
      "</a>" +
      '<div class="map-cat-group">' +
      categories
        .map(function (category) {
          return (
            '<a class="map-cat" href="' +
            moduleHash(module.id, category.id) +
            '" data-map-node="cat-' +
            esc(category.id) +
            '"><span class="map-cat-name">' +
            esc(category.name) +
            '</span><span class="map-cat-count">' +
            num(category.count) +
            "</span></a>"
          );
        })
        .join("") +
      "</div>" +
      "</div>"
    );
  }

  function mindMapHtml() {
    var stats = KB.meta.stats || {};
    return (
      '<div class="mind-map" id="mindMap">' +
      '<svg class="map-links" id="mapLinks" aria-hidden="true"></svg>' +
      '<div class="map-root" data-map-node="root">' +
      '<img class="map-root-mark" src="assets/logo.png" alt="">' +
      "<strong>TikTok Shop POP 知识库</strong>" +
      "<span>" +
      num(stats.articles) +
      " 篇文章 · " +
      num(stats.modules) +
      " 大模块</span>" +
      "</div>" +
      '<div class="map-branches">' +
      KB.modules.map(mapModuleHtml).join("") +
      "</div>" +
      "</div>"
    );
  }

  function heroHtml() {
    var stats = KB.meta.stats || {};
    return (
      '<section class="hero">' +
      '<span class="hero-kicker">TIKTOK SHOP · POP 知识库</span>' +
      '<h1>TikTok Shop POP 知识库 <span class="hero-title-accent">离线知识库</span></h1>' +
      '<p class="hero-lead">美国 / 东南亚 × 跨境规则中心 / 跨境功能指南，系统整理成一座可搜索的离线知识库。文章正文已保存在本地，断网也能阅读；只有点「查看官网原文」时才需要联网。</p>' +
      '<div class="hero-chips">' +
      '<span class="hero-chip"><span class="chip-dot"></span><strong>' +
      num(stats.articles) +
      "</strong> 篇文章</span>" +
      '<span class="hero-chip"><span class="chip-dot"></span><strong>' +
      num(stats.categories) +
      "</strong> 个分类</span>" +
      '<span class="hero-chip"><span class="chip-dot"></span><strong>' +
      num(stats.modules) +
      "</strong> 大模块</span>" +
      '<span class="hero-chip is-muted"><span class="chip-dot"></span>本地离线 · 全量正文</span>' +
      "</div>" +
      "</section>"
    );
  }

  function homeView() {
    var latest = sortArticles(KB.articles, "latest").slice(0, 6);
    return (
      '<section class="view home-view">' +
      heroHtml() +
      '<section class="panel map-panel" aria-labelledby="mapTitle">' +
      '<div class="section-head">' +
      '<div><span class="eyebrow">KNOWLEDGE MAP</span><h2 id="mapTitle">知识地图</h2></div>' +
      '<p class="section-hint">从中心主题出发，点击任意模块或分类节点，直接进入对应内容。</p>' +
      "</div>" +
      '<div class="mind-map-wrap">' +
      mindMapHtml() +
      "</div>" +
      "</section>" +
      '<section class="home-section" aria-labelledby="recentTitle">' +
      '<div class="section-head">' +
      '<div><span class="eyebrow">LATEST UPDATES</span><h2 id="recentTitle">最近更新</h2></div>' +
      '<p class="section-hint">按发布时间排序，最近更新的 6 篇内容。</p>' +
      "</div>" +
      '<div class="article-grid">' +
      latest.map(articleCard).join("") +
      "</div>" +
      "</section>" +
      footerHtml() +
      "</section>"
    );
  }

  function moduleView(route) {
    var module = MODULE_MAP[route.moduleId];
    var category = route.cat ? CATEGORY_MAP[route.cat] : null;
    var list = KB.articles.filter(function (article) {
      return (
        article.moduleId === module.id &&
        (!route.cat || article.categoryId === route.cat)
      );
    });
    list = sortArticles(list, route.sort);

    var pillHtml = [
      '<a class="filter-pill' +
        (route.cat ? "" : " is-active") +
        '" href="' +
        moduleHash(module.id, null, route.sort) +
        '">全部 <span>' +
        num(module.articleCount) +
        "</span></a>",
    ].concat(
      (module.categories || []).map(function (cat) {
        return (
          '<a class="filter-pill' +
          (route.cat === cat.id ? " is-active" : "") +
          '" href="' +
          moduleHash(module.id, cat.id, route.sort) +
          '">' +
          esc(cat.name) +
          " <span>" +
          num(cat.count) +
          "</span></a>"
        );
      })
    ).join("");

    var selected = {};
    ["latest", "views", "title"].forEach(function (value) {
      selected[value] = route.sort === value ? " selected" : "";
    });

    // 手机端的分类筛选：用原生下拉框代替长长的横向标签行
    var catOptions = '<option value="">全部分类（' + num(module.articleCount) + '）</option>' +
      (module.categories || []).map(function (cat) {
        return '<option value="' + esc(cat.id) + '"' + (route.cat === cat.id ? " selected" : "") + '>' +
          esc(cat.name) + '（' + num(cat.count) + '）</option>';
      }).join("");

    var content = list.length
      ? '<div class="article-grid">' + list.map(articleCard).join("") + "</div>"
      : '<div class="empty-state"><span class="empty-icon">' +
        ico("search") +
        '</span><h2>这个分类下暂时没有内容</h2><p>可以切换到其他分类，或回到知识地图浏览全部模块。</p><div class="empty-actions"><a class="btn btn-primary" href="#/home">返回知识地图</a></div></div>';

    return (
      '<section class="view module-view" style="' +
      accentStyle(module) +
      '">' +
      '<nav class="breadcrumb" aria-label="面包屑"><a href="#/home">知识总览</a><span class="sep">/</span><span class="current">' +
      esc(module.name) +
      "</span>" +
      (category ? '<span class="sep">/</span><span class="current">' + esc(category.category.name) + "</span>" : "") +
      "</nav>" +
      '<header class="module-header">' +
      '<span class="module-header-icon">' +
      ico(module.icon) +
      "</span>" +
      '<div class="module-header-copy"><span class="eyebrow">KNOWLEDGE MODULE</span><h1>' +
      esc(module.name) +
      '</h1><p class="module-desc">' +
      esc(module.description) +
      '</p><div class="module-stats"><span>' +
      num(module.articleCount) +
      " 篇内容</span><span>" +
      num(module.categoryCount) +
      " 个分类</span><span>最近更新 " +
      prettyDate(module.updatedAt) +
      "</span></div></div>" +
      "</header>" +
      '<div class="module-controls">' +
      '<div class="category-pills" aria-label="分类筛选">' +
      pillHtml +
      "</div>" +
      '<label class="cat-select-control"><span>分类</span><span class="select-wrap"><select data-cat-select aria-label="分类筛选">' +
      catOptions +
      "</select></span></label>" +
      '<label class="sort-control"><span>排序</span><span class="select-wrap"><select data-sort aria-label="排序方式">' +
      '<option value="latest"' +
      selected.latest +
      ">最新发布</option>" +
      '<option value="views"' +
      selected.views +
      ">最多阅读</option>" +
      '<option value="title"' +
      selected.title +
      ">标题排序</option>" +
      "</select></span></label>" +
      "</div>" +
      '<div class="list-info"><span>共 <strong>' +
      num(list.length) +
      "</strong> 篇</span><span class=\"sep\">·</span><span>当前分类：<strong class=\"accent-text\">" +
      esc(route.cat ? (category ? category.category.name : "") : "全部内容") +
      "</strong></span></div>" +
      content +
      footerHtml() +
      "</section>"
    );
  }

  function relatedCard(article) {
    var module = MODULE_MAP[article.moduleId];
    if (!module) return "";
    var thumb = article.cover
      ? '<img src="' + esc(article.cover) + '" alt="" loading="lazy" decoding="async">'
      : "";
    return (
      '<a class="related-card" href="' +
      articleHash(article.id) +
      '">' +
      '<span class="related-thumb">' +
      thumb +
      "</span>" +
      '<span class="related-copy"><span>' +
      esc(article.categoryName) +
      "</span><strong>" +
      esc(article.title) +
      "</strong></span>" +
      "</a>"
    );
  }

  function articleView(route) {
    var article = ARTICLE_MAP[route.id];
    if (!article) {
      return notFoundView("没有找到这篇文章", "链接可能已经失效，或者这篇文章不在当前离线库中。", "#/home", "返回知识地图");
    }
    var module = MODULE_MAP[article.moduleId];
    if (!module) {
      return notFoundView("文章分类缺失", "知识库数据中找不到这篇文章所属的模块。", "#/home", "返回知识地图");
    }

    var backHref = moduleHash(module.id, article.categoryId);
    var badges =
      '<a class="badge badge-accent" href="#/module/' +
      encodeURIComponent(module.id) +
      '">' +
      ico(module.icon) +
      esc(module.name) +
      "</a>" +
      '<a class="badge" href="' +
      moduleHash(module.id, article.categoryId) +
      '">' +
      esc(article.categoryName) +
      "</a>";

    var meta =
      '<div class="article-meta">' +
      "<span>" +
      ico("calendar") +
      '<time datetime="' +
      esc(article.date) +
      '">' +
      prettyDate(article.date) +
      "</time></span>" +
      "<span>" +
      ico("clock") +
      num(article.readMinutes) +
      " 分钟阅读</span>" +
      "<span>" +
      ico("eye") +
      num(article.views) +
      " 次浏览</span>" +
      (article.wordCount ? "<span>" + num(article.wordCount) + " 字</span>" : "") +
      "</div>";

    var cover = article.cover
      ? '<figure class="article-cover"><img src="' +
        esc(article.cover) +
        '" alt="' +
        esc(article.title) +
        ' 的封面图" loading="eager" decoding="async"></figure>'
      : "";

    var toc = "";
    if (Array.isArray(article.toc) && article.toc.length >= 3) {
      toc =
        '<details class="article-toc" open><summary>本文目录 · ' +
        article.toc.length +
        ' 节</summary><div class="toc-grid">' +
        article.toc
          .map(function (item, index) {
            return (
              '<button type="button" class="toc-link' +
              (item.level === 3 ? " toc-level-3" : "") +
              '" data-toc-target="' +
              esc(item.id) +
              '"><span class="toc-index">' +
              String(index + 1).padStart(2, "0") +
              "</span><span>" +
              esc(item.title) +
              "</span></button>"
            );
          })
          .join("") +
        "</div></details>";
    }

    var attachments = "";
    if (Array.isArray(article.attachments) && article.attachments.length) {
      attachments =
        '<section class="article-attachments" aria-labelledby="attachmentsTitle"><h2 id="attachmentsTitle">' +
        ico("file") +
        "附件下载</h2><ul class=\"attachment-list\">" +
        article.attachments
          .map(function (att) {
            return (
              '<li><a class="attachment-link" href="' +
              esc(att.href) +
              '" download><span class="attachment-icon">' +
              ico("file") +
              '</span><span class="attachment-copy"><span class="attachment-title">' +
              esc(att.title) +
              '</span><span class="attachment-meta">' +
              esc(att.type || "文件") +
              (att.sizeLabel ? " · " + esc(att.sizeLabel) : "") +
              " · 本地文件</span></span></a></li>"
            );
          })
          .join("") +
        "</ul></section>";
    }

    var source =
      '<section class="article-source">' +
      "<div><strong>内容来源</strong><p>" +
      esc(KB.meta.notice) +
      "</p></div>" +
      '<a class="btn btn-primary" href="' +
      esc(article.sourceUrl) +
      '" target="_blank" rel="noopener noreferrer">查看官网原文' +
      ico("external") +
      "</a>" +
      "</section>";

    var relatedSource = KB.articles.filter(function (item) {
      return item.id !== article.id && item.categoryId === article.categoryId;
    });
    if (!relatedSource.length) {
      relatedSource = KB.articles.filter(function (item) {
        return item.id !== article.id && item.moduleId === article.moduleId;
      });
    }
    var related = sortArticles(relatedSource, "latest").slice(0, 4);
    var relatedHtml = related.length
      ? '<section class="article-related" aria-labelledby="relatedTitle"><div class="section-head"><div><span class="eyebrow">CONTINUE READING</span><h2 id="relatedTitle">继续阅读</h2></div><p class="section-hint">同分类或同一模块下的相关内容。</p></div><div class="related-grid">' +
        related.map(relatedCard).join("") +
        "</div></section>"
      : "";

    var toolbar =
      '<div class="article-toolbar">' +
      '<a class="back-link" href="' +
      backHref +
      '">' +
      ico("arrowLeft") +
      "返回 " +
      esc(article.categoryName) +
      "</a>" +
      (article.hasBody
        ? '<div class="text-tools" aria-label="正文字号"><button class="font-btn" type="button" data-font="dec" aria-label="减小正文字号">A−</button><button class="font-btn" type="button" data-font="inc" aria-label="增大正文字号">A+</button></div>'
        : "") +
      "</div>";

    return (
      '<section class="view article-view" style="' +
      accentStyle(module) +
      '">' +
      '<nav class="breadcrumb" aria-label="面包屑"><a href="#/home">知识总览</a><span class="sep">/</span><a href="#/module/' +
      encodeURIComponent(module.id) +
      '">' +
      esc(module.name) +
      '</a><span class="sep">/</span><a href="' +
      backHref +
      '">' +
      esc(article.categoryName) +
      '</a><span class="sep">/</span><span class="current">正文</span></nav>' +
      toolbar +
      '<article class="article-doc">' +
      '<header class="article-head">' +
      '<div class="article-badges">' +
      badges +
      "</div>" +
      "<h1>" +
      esc(article.title) +
      "</h1>" +
      (article.summary ? '<p class="article-summary">' + esc(article.summary) + "</p>" : "") +
      meta +
      "</header>" +
      cover +
      toc +
      '<div class="article-body" id="articleBody">' +
      article.content +
      "</div>" +
      attachments +
      source +
      "</article>" +
      relatedHtml +
      footerHtml() +
      "</section>"
    );
  }

  function notFoundView(title, text, href, action) {
    return (
      '<section class="view"><div class="empty-state"><span class="empty-icon">' +
      ico("search") +
      "</span><h2>" +
      esc(title) +
      "</h2><p>" +
      esc(text) +
      '</p><div class="empty-actions"><a class="btn btn-primary" href="' +
      esc(href) +
      '">' +
      esc(action) +
      "</a></div></div>" +
      footerHtml() +
      "</section>"
    );
  }

  function resultItem(result, tokens) {
    var article = result.article;
    var module = MODULE_MAP[article.moduleId];
    if (!module) return "";
    return (
      '<a class="result-item" href="' +
      articleHash(article.id) +
      '" style="' +
      accentStyle(module) +
      '">' +
      '<div class="result-main">' +
      '<span class="result-meta"><span class="result-cat">' +
      esc(module.name) +
      " · " +
      esc(article.categoryName) +
      "</span><span>" +
      prettyDate(article.date) +
      "</span></span>" +
      "<h2>" +
      highlight(article.title, tokens) +
      "</h2><p>" +
      highlight(result.snippet, tokens) +
      "</p>" +
      "</div>" +
      '<span class="result-arrow">' +
      ico("arrow") +
      "</span>" +
      "</a>"
    );
  }

  function searchView(route) {
    var query = String(route.q || "").trim();
    var tokens = tokenize(query);
    var scope = route.module === "all" ? "全部模块" : moduleName(route.module);
    var filterHtml =
      '<a class="filter-pill' +
      (route.module === "all" ? " is-active" : "") +
      '" href="' +
      searchHash(query, "all") +
      '">全部模块</a>' +
      KB.modules
        .map(function (module) {
          return (
            '<a class="filter-pill' +
            (route.module === module.id ? " is-active" : "") +
            '" href="' +
            searchHash(query, module.id) +
            '">' +
            esc(module.name) +
            "</a>"
          );
        })
        .join("");

    if (!query) {
      return (
        '<section class="view search-view">' +
        '<header class="page-head"><span class="eyebrow">SEARCH</span><h1>搜索知识库</h1><p>输入关键词，检索 ' +
        num(KB.meta.stats.articles) +
        ' 篇文章的标题、摘要与正文。支持用空格分隔多个关键词。</p></header>' +
        '<div class="empty-state"><span class="empty-icon">' +
        ico("search") +
        '</span><h2>从关键词开始</h2><p>例如：海外仓、Listing、KYC、广告、选品、配送时效。也可以直接浏览下方的知识模块。</p><div class="empty-actions">' +
        KB.modules
          .map(function (module) {
            return (
              '<a class="btn btn-ghost" href="#/module/' +
              encodeURIComponent(module.id) +
              '">' +
              esc(module.name) +
              "</a>"
            );
          })
          .join("") +
        "</div></div>" +
        footerHtml() +
        "</section>"
      );
    }

    var results = searchArticles(query, route.module, tokens);
    var content;
    if (results.length) {
      content =
        '<div class="search-summary"><span>共 <strong>' +
        num(results.length) +
        "</strong> 篇匹配</span><span>按相关度排序</span></div>" +
        '<div class="search-results">' +
        results
          .map(function (result) {
            return resultItem(result, tokens);
          })
          .join("") +
        "</div>";
    } else {
      content =
        '<div class="empty-state"><span class="empty-icon">' +
        ico("search") +
        "</span><h2>没有找到匹配内容</h2><p>没有同时包含这些关键词的文章。可以试试更短的关键词、拆分词语，或者切换到全部模块。</p><div class=\"empty-actions\"><a class=\"btn btn-primary\" href=\"" +
        searchHash(query, "all") +
        '">在全部模块中搜索</a><a class="btn btn-ghost" href="#/home">返回知识地图</a></div></div>';
    }

    return (
      '<section class="view search-view">' +
      '<header class="page-head"><span class="eyebrow">SEARCH</span><h1>搜索结果</h1><p>关键词 “<strong>' +
      esc(query) +
      "</strong>” · 在" +
      esc(scope) +
      "中找到 <strong>" +
      num(results.length) +
      "</strong> 篇内容</p></header>" +
      '<div class="search-filter-row" aria-label="搜索范围">' +
      filterHtml +
      "</div>" +
      content +
      footerHtml() +
      "</section>"
    );
  }

  function moduleName(id) {
    return MODULE_MAP[id] ? MODULE_MAP[id].name : "全部模块";
  }

  function updateSidebar(route) {
    var activeModuleId = null;
    var activeCategoryId = null;
    if (route.name === "module") {
      activeModuleId = route.moduleId;
      activeCategoryId = route.cat;
    } else if (route.name === "article") {
      var article = ARTICLE_MAP[route.id];
      if (article) {
        activeModuleId = article.moduleId;
        activeCategoryId = article.categoryId;
      }
    }

    var home = $("#navHome");
    if (home) {
      var homeActive = route.name === "home";
      home.classList.toggle("is-active", homeActive);
      if (homeActive) home.setAttribute("aria-current", "page");
      else home.removeAttribute("aria-current");
    }

    $$("[data-sidebar-module]").forEach(function (element) {
      var active = element.getAttribute("data-sidebar-module") === activeModuleId;
      element.classList.toggle("is-active", active);
      if (active) element.setAttribute("aria-current", "page");
      else element.removeAttribute("aria-current");
    });

    var panel = $("#sidebarCats");
    if (!panel) return;
    var module = activeModuleId ? MODULE_MAP[activeModuleId] : null;
    if (!module) {
      panel.hidden = true;
      panel.innerHTML = "";
      return;
    }
    panel.hidden = false;
    panel.innerHTML =
      '<div class="nav-label"><span>分类筛选</span><span class="nav-label-module" style="color:' +
      esc(module.accent) +
      '">' +
      esc(module.name) +
      "</span></div>" +
      '<a class="cat-link' +
      (!activeCategoryId ? " is-active" : "") +
      '" href="' +
      moduleHash(module.id) +
      '">全部内容<span>' +
      num(module.articleCount) +
      "</span></a>" +
      (module.categories || [])
        .map(function (category) {
          return (
            '<a class="cat-link' +
            (activeCategoryId === category.id ? " is-active" : "") +
            '" href="' +
            moduleHash(module.id, category.id) +
            '" style="--accent:' +
            esc(module.accent) +
            '"><span class="cat-dot"></span>' +
            esc(category.name) +
            "<span>" +
            num(category.count) +
            "</span></a>"
          );
        })
        .join("");
  }

  function renderFromHash() {
    var route = parseRoute();
    var previous = state.route;
    closeNav();
    closeLightbox();
    hideSearchPanel();

    if (route.name === "search") {
      setSearchValue(route.q || "");
    } else if (route.name === "home" || route.name === "module") {
      setSearchValue("");
    }

    var view = $("#view");
    if (!view) return;

    if (route.name === "article") {
      var wanted = ARTICLE_MAP[route.id];
      if (wanted && wanted.content === undefined) {
        var wm = wanted.moduleId;
        var cst = contentState[wm];
        if (cst === "error") {
          view.innerHTML = loadingView("正文加载失败，请联网后刷新重试");
          state.route = route; updateSidebar(route); updateDocumentTitle(route); updateScrollUi();
          return;
        }
        if (cst === "loading") {
          view.innerHTML = loadingView("正在加载正文…");
          state.route = route; updateSidebar(route); updateDocumentTitle(route); updateScrollUi();
          return;
        }
        view.innerHTML = loadingView("正在加载正文…");
        state.route = route; updateSidebar(route); updateDocumentTitle(route); updateScrollUi();
        loadModuleContent(wm, function () { renderFromHash(); });
        return;
      }
    }

    if (route.name === "search" && String(route.q || "").trim() && !allContentLoaded()) {
      view.innerHTML = loadingView("正在加载全文搜索索引…");
      state.route = route; updateSidebar(route); updateDocumentTitle(route); updateScrollUi();
      if (!allContentLoading) {
        allContentLoading = true;
        loadAllContent(function () { allContentLoading = false; renderFromHash(); });
      }
      return;
    }

    var html;
    if (route.name === "module") {
      html = moduleView(route);
    } else if (route.name === "article") {
      html = articleView(route);
    } else if (route.name === "search") {
      html = searchView(route);
    } else {
      html = homeView();
    }

    var view = $("#view");
    if (!view) return;
    view.innerHTML = html;
    state.route = route;
    updateSidebar(route);
    applyFontScale();
    updateDocumentTitle(route);
    updateHeaderHeight();
    updateScrollUi();

    if (route.name === "home") {
      window.requestAnimationFrame(drawMapLinks);
      if (document.fonts && document.fonts.ready) document.fonts.ready.then(drawMapLinks);
    }
    if (previous) {
      window.scrollTo({ top: 0, behavior: "auto" });
    }
  }

  function updateDocumentTitle(route) {
    if (route.name === "module") {
      document.title = moduleName(route.moduleId) + " · TikTok Shop POP 知识库";
    } else if (route.name === "article") {
      var article = ARTICLE_MAP[route.id];
      document.title = (article ? article.title : "文章") + " · TikTok Shop POP 知识库";
    } else if (route.name === "search") {
      document.title = (route.q ? "“" + route.q + "”的搜索结果" : "搜索") + " · TikTok Shop POP 知识库";
    } else {
      document.title = "TikTok Shop POP 知识库 · 离线知识库";
    }
  }

  /* ------------------------------------------------------------------------
     Mind-map connectors
     ------------------------------------------------------------------------ */

  function drawMapLinks() {
    var map = $("#mindMap");
    var svg = $("#mapLinks");
    var root = map ? map.querySelector(".map-root") : null;
    if (!map || !svg || !root) return;
    if (window.matchMedia && window.matchMedia("(max-width: 960px)").matches) {
      svg.innerHTML = "";
      return;
    }
    var mapRect = map.getBoundingClientRect();
    if (!mapRect.width || !mapRect.height) return;
    svg.setAttribute("viewBox", "0 0 " + mapRect.width + " " + mapRect.height);
    var rootRect = root.getBoundingClientRect();
    var rootX = rootRect.right - mapRect.left;
    var rootY = rootRect.top - mapRect.top + rootRect.height / 2;
    var pieces = [];
    $$(".map-branch", map).forEach(function (branch) {
      var moduleNode = $(".map-module", branch);
      if (!moduleNode) return;
      var moduleRect = moduleNode.getBoundingClientRect();
      var moduleX = moduleRect.left - mapRect.left;
      var moduleY = moduleRect.top - mapRect.top + moduleRect.height / 2;
      var accent = branch.style.getPropertyValue("--accent").trim() || "#f01e45";
      pieces.push(
        '<path d="' +
          pathBetween(rootX, rootY, moduleX, moduleY) +
          '" fill="none" stroke="' +
          esc(accent) +
          '" stroke-width="1.8" stroke-linecap="round" stroke-opacity="0.62"/>'
      );
      var moduleRight = moduleRect.right - mapRect.left;
      $$(".map-cat", branch).forEach(function (categoryNode) {
        var catRect = categoryNode.getBoundingClientRect();
        var catX = catRect.left - mapRect.left;
        var catY = catRect.top - mapRect.top + catRect.height / 2;
        pieces.push(
          '<path d="' +
            pathBetween(moduleRight, moduleY, catX, catY) +
            '" fill="none" stroke="' +
            esc(accent) +
            '" stroke-width="1.15" stroke-linecap="round" stroke-opacity="0.28"/>'
        );
      });
    });
    svg.innerHTML = pieces.join("");
  }

  function pathBetween(x1, y1, x2, y2) {
    if (x2 <= x1) return "M" + x1 + " " + y1 + " L" + x2 + " " + y2;
    var bend = Math.max(22, (x2 - x1) * 0.48);
    return (
      "M" +
      x1.toFixed(1) +
      " " +
      y1.toFixed(1) +
      " C" +
      (x1 + bend).toFixed(1) +
      " " +
      y1.toFixed(1) +
      " " +
      (x2 - bend).toFixed(1) +
      " " +
      y2.toFixed(1) +
      " " +
      x2.toFixed(1) +
      " " +
      y2.toFixed(1)
    );
  }

  /* ------------------------------------------------------------------------
     Search UI
     ------------------------------------------------------------------------ */

  var searchInput = $("#searchInput");
  var searchPanel = $("#searchPanel");
  var searchClear = $("#searchClear");
  var searchShell = $("#searchShell");

  function setSearchValue(value) {
    if (!searchInput) return;
    searchInput.value = value || "";
    if (searchShell) searchShell.classList.toggle("has-query", Boolean(value));
    if (searchClear) searchClear.hidden = !value;
  }

  function hideSearchPanel() {
    if (!searchPanel) return;
    searchPanel.hidden = true;
    if (searchInput) searchInput.setAttribute("aria-expanded", "false");
  }

  function renderSearchPanel() {
    if (!searchInput || !searchPanel || !searchShell) return;
    var query = searchInput.value.trim();
    searchShell.classList.toggle("has-query", Boolean(query));
    if (searchClear) searchClear.hidden = !query;
    if (!query) {
      hideSearchPanel();
      return;
    }
    var tokens = tokenize(query);
    var results = searchArticles(query, "all", tokens);
    var top = results.slice(0, 5);
    var body =
      '<div class="search-panel-head"><span>快速结果</span><span>' +
      num(results.length) +
      " 篇匹配</span></div>";
    if (top.length) {
      body += top
        .map(function (result) {
          var article = result.article;
          var module = MODULE_MAP[article.moduleId];
          return (
            '<a class="quick-result" href="' +
            articleHash(article.id) +
            '"><span class="quick-result-title">' +
            highlight(article.title, tokens) +
            '</span><span class="quick-result-meta">' +
            esc(module ? module.name : "") +
            " / " +
            esc(article.categoryName) +
            " · " +
            prettyDate(article.date) +
            '</span><span class="quick-result-snippet">' +
            highlight(result.snippet, tokens) +
            "</span></a>"
          );
        })
        .join("");
      body +=
        '<a class="search-all" href="' +
        searchHash(query, "all") +
        '"><span>查看全部 ' +
        num(results.length) +
        ' 条结果</span><span class="search-all-key">↵</span></a>';
    } else {
      body +=
        '<div class="search-panel-empty">没有找到与 “' +
        esc(query) +
        '” 相关的内容<br><span>试试更短的关键词，或按回车查看完整搜索页。</span></div>';
    }
    searchPanel.innerHTML = body;
    searchPanel.hidden = false;
    searchInput.setAttribute("aria-expanded", "true");
  }

  /* ------------------------------------------------------------------------
     Mobile navigation, lightbox, scroll UI, header height
     ------------------------------------------------------------------------ */

  function openNav() {
    document.body.classList.add("nav-open");
    var button = $("#mobileMenuBtn");
    var backdrop = $("#sidebarBackdrop");
    if (button) button.setAttribute("aria-expanded", "true");
    if (backdrop) backdrop.hidden = false;
  }

  function closeNav() {
    if (!document.body.classList.contains("nav-open")) {
      var backdrop = $("#sidebarBackdrop");
      if (backdrop) backdrop.hidden = true;
      var button = $("#mobileMenuBtn");
      if (button) button.setAttribute("aria-expanded", "false");
      return;
    }
    document.body.classList.remove("nav-open");
    var button2 = $("#mobileMenuBtn");
    var backdrop2 = $("#sidebarBackdrop");
    if (button2) button2.setAttribute("aria-expanded", "false");
    if (backdrop2) backdrop2.hidden = true;
  }

  function openLightbox(image) {
    var lightbox = $("#lightbox");
    var lightboxImg = $("#lightboxImg");
    var caption = $("#lightboxCaption");
    if (!lightbox || !lightboxImg) return;
    state.lastFocusBeforeLightbox = document.activeElement;
    lightboxImg.src = image.currentSrc || image.src;
    lightboxImg.alt = image.alt || "";
    if (caption) caption.textContent = image.alt || "";
    lightbox.hidden = false;
    document.body.classList.add("lightbox-open");
    var close = $("#lightboxClose");
    if (close) close.focus();
  }

  function closeLightbox() {
    var lightbox = $("#lightbox");
    if (!lightbox || lightbox.hidden) return;
    lightbox.hidden = true;
    var lightboxImg = $("#lightboxImg");
    if (lightboxImg) lightboxImg.src = "";
    document.body.classList.remove("lightbox-open");
    if (state.lastFocusBeforeLightbox && state.lastFocusBeforeLightbox.focus) {
      state.lastFocusBeforeLightbox.focus();
    }
    state.lastFocusBeforeLightbox = null;
  }

  var scrollScheduled = false;
  function updateScrollUi() {
    var scrollTop = window.scrollY || document.documentElement.scrollTop || 0;
    var toTop = $("#toTop");
    if (toTop) toTop.hidden = scrollTop < 520;
    var progress = $("#topbarProgress");
    var route = state.route || parseRoute();
    if (!progress) return;
    if (route.name !== "article") {
      progress.hidden = true;
      return;
    }
    var max = document.documentElement.scrollHeight - window.innerHeight;
    var ratio = max > 0 ? Math.min(1, Math.max(0, scrollTop / max)) : 0;
    progress.hidden = false;
    progress.style.transform = "scaleX(" + ratio.toFixed(4) + ")";
  }

  function onScroll() {
    if (scrollScheduled) return;
    scrollScheduled = true;
    window.requestAnimationFrame(function () {
      scrollScheduled = false;
      updateScrollUi();
    });
  }

  var headerHeightScheduled = false;
  function updateHeaderHeight() {
    if (headerHeightScheduled) return;
    headerHeightScheduled = true;
    window.requestAnimationFrame(function () {
      headerHeightScheduled = false;
      var header = $("#topbar");
      if (!header) return;
      var height = header.getBoundingClientRect().height;
      document.documentElement.style.setProperty("--header-h", height + "px");
      if ($("#mindMap")) drawMapLinks();
    });
  }

  /* ------------------------------------------------------------------------
     Sidebar build and event wiring
     ------------------------------------------------------------------------ */

  function buildSidebar() {
    var cards = $("#moduleCards");
    if (!cards) return;
    cards.innerHTML = KB.modules
      .map(function (module) {
        return (
          '<a class="module-card" data-sidebar-module="' +
          esc(module.id) +
          '" href="#/module/' +
          encodeURIComponent(module.id) +
          '" style="' +
          accentStyle(module) +
          '">' +
          '<span class="module-icon">' +
          ico(module.icon) +
          "</span>" +
          '<span class="module-copy"><span class="module-name">' +
          esc(module.name) +
          '</span><span class="module-meta">' +
          num(module.categoryCount) +
          " 个分类 · " +
          num(module.articleCount) +
          " 篇</span></span>" +
          '<span class="module-arrow">' +
          ico("arrow") +
          "</span>" +
          "</a>"
        );
      })
      .join("");
  }

  function bindEvents() {
    window.addEventListener("hashchange", renderFromHash);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", function () {
      updateHeaderHeight();
      if (window.innerWidth > 960) closeNav();
      if ($("#mindMap")) drawMapLinks();
    });

    var mobileButton = $("#mobileMenuBtn");
    if (mobileButton) {
      mobileButton.addEventListener("click", function () {
        if (document.body.classList.contains("nav-open")) closeNav();
        else openNav();
      });
    }
    var backdrop = $("#sidebarBackdrop");
    if (backdrop) backdrop.addEventListener("click", closeNav);
    var sidebar = $("#sidebar");
    if (sidebar) {
      sidebar.addEventListener("click", function (event) {
        if (event.target.closest("a")) closeNav();
      });
    }

    if (searchInput) {
      searchInput.addEventListener("focus", function () {
        if (searchInput.value.trim()) renderSearchPanel();
      });
      searchInput.addEventListener("input", function () {
        var value = searchInput.value;
        renderSearchPanel();
        var route = state.route;
        if (route && route.name === "search" && !value.trim()) {
          location.hash = "#/home";
        }
      });
      searchInput.addEventListener("keydown", function (event) {
        if (event.isComposing) return;
        if (event.key === "Enter") {
          var q = searchInput.value.trim();
          if (!q) return;
          event.preventDefault();
          var current = state.route;
          var moduleId = current && current.name === "search" ? current.module : "all";
          location.hash = searchHash(q, moduleId);
          hideSearchPanel();
        } else if (event.key === "Escape") {
          hideSearchPanel();
          searchInput.blur();
        } else if (event.key === "ArrowDown") {
          var first = searchPanel && searchPanel.querySelector(".quick-result");
          if (first) {
            event.preventDefault();
            first.focus();
          }
        }
      });
    }
    if (searchClear) {
      searchClear.addEventListener("click", function () {
        setSearchValue("");
        hideSearchPanel();
        var route = state.route;
        if (route && route.name === "search") location.hash = "#/home";
        if (searchInput) searchInput.focus();
      });
    }
    document.addEventListener("click", function (event) {
      if (searchShell && !searchShell.contains(event.target)) hideSearchPanel();
    });
    document.addEventListener("focusin", function (event) {
      if (searchShell && searchInput && searchPanel && !searchPanel.hidden) {
        if (!searchShell.contains(event.target)) hideSearchPanel();
      }
    });
    document.addEventListener("keydown", function (event) {
      var target = event.target;
      var isTyping =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);

      if (event.key === "Escape") {
        var lightbox = $("#lightbox");
        if (lightbox && !lightbox.hidden) {
          closeLightbox();
          return;
        }
        if (document.body.classList.contains("nav-open")) {
          closeNav();
          return;
        }
        if (searchPanel && !searchPanel.hidden) {
          hideSearchPanel();
          return;
        }
      }
      if (
        (event.key === "/" && !isTyping && !event.ctrlKey && !event.metaKey && !event.altKey) ||
        ((event.ctrlKey || event.metaKey) && !event.altKey && String(event.key).toLowerCase() === "k")
      ) {
        if (!searchInput) return;
        event.preventDefault();
        searchInput.focus();
        searchInput.select();
      }
    });

    var view = $("#view");
    if (view) {
      view.addEventListener("click", function (event) {
        var image = event.target.closest(".article-body img");
        if (image && !image.closest("a")) {
          openLightbox(image);
          return;
        }
        var toc = event.target.closest("[data-toc-target]");
        if (toc) {
          var id = toc.getAttribute("data-toc-target");
          var heading = id ? document.getElementById(id) : null;
          if (heading) {
            heading.scrollIntoView({
              behavior: prefersReducedMotion() ? "auto" : "smooth",
              block: "start",
            });
          }
          return;
        }
        var fontButton = event.target.closest(".font-btn");
        if (fontButton) {
          var direction = fontButton.getAttribute("data-font");
          var next = state.fontScale + (direction === "inc" ? 0.05 : -0.05);
          next = Math.round(Math.min(1.2, Math.max(0.9, next)) * 100) / 100;
          state.fontScale = next;
          saveFontScale(next);
          applyFontScale();
        }
      });
      view.addEventListener("change", function (event) {
        var select = event.target.closest("[data-sort]");
        if (select) {
          var route = state.route;
          if (!route || route.name !== "module") return;
          location.hash = moduleHash(route.moduleId, route.cat, select.value);
          return;
        }
        var catSelect = event.target.closest("[data-cat-select]");
        if (catSelect) {
          var route2 = state.route;
          if (!route2 || route2.name !== "module") return;
          location.hash = moduleHash(route2.moduleId, catSelect.value || null, route2.sort);
        }
      });
    }

    var top = $("#toTop");
    if (top) {
      top.addEventListener("click", function () {
        window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? "auto" : "smooth" });
      });
    }
    var lightbox = $("#lightbox");
    if (lightbox) {
      lightbox.addEventListener("click", function (event) {
        if (event.target === lightbox) closeLightbox();
      });
    }
    var lightboxClose = $("#lightboxClose");
    if (lightboxClose) lightboxClose.addEventListener("click", closeLightbox);

    if (window.ResizeObserver) {
      var observer = new ResizeObserver(function () {
        updateHeaderHeight();
        if ($("#mindMap")) drawMapLinks();
      });
      var header = $("#topbar");
      if (header) observer.observe(header);
    }
  }

  function prefersReducedMotion() {
    return Boolean(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }

  function initialise() {
    var stats = KB.meta.stats || {};
    var statsLabel = $("#topStats");
    if (statsLabel) {
      statsLabel.textContent = num(stats.articles) + " 篇 · " + num(stats.categories) + " 分类";
    }
    if (searchInput) {
      searchInput.placeholder = "搜索 " + num(stats.articles) + " 篇文章、分类或关键词…";
    }
    buildSidebar();
    bindEvents();
    setSearchValue("");
    applyFontScale();
    renderFromHash();
    updateHeaderHeight();
    updateScrollUi();
  }

  initialise();
})();
