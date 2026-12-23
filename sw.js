/* TikTok Shop POP 知识库 · PWA Service Worker
 *
 * 说明：
 *  - CORE 缓存：index.html、样式、脚本、全量 kb-data.js、图标 —— 首次安装时预缓存
 *  - IMG 缓存：assets/images/*.webp —— 看过哪张缓存哪张（按需），离线可看
 *  - 导航请求 / kb-data.js：网络优先，断网时回退缓存
 *  - 其它核心静态文件：缓存优先 + 后台更新（stale-while-revalidate）
 *
 * 发布新数据时把 SW_BUILD 改成新值（scripts/bump_sw.py 会自动做），
 * 浏览器检测到 sw.js 变化后会装新缓存并清掉旧的 pop-core-* 缓存。
 */
const SW_BUILD = "pop-kb-20261223-200320";
const CORE_CACHE = "pop-core-" + SW_BUILD;
const IMG_CACHE = "pop-images-v1";

const CORE_FILES = [
  "./",
  "./index.html",
  "./styles.css",
  "./app.js",
  "./pwa.js",
  "./manifest.webmanifest",
  "./data/kb-data.js",
  "./assets/logo.png",
  "./assets/favicon.png",
  "./assets/icons/icon-192.png",
  "./assets/icons/icon-512.png",
  "./assets/icons/icon-512-maskable.png",
  "./assets/icons/apple-touch-icon.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CORE_CACHE);
    // 逐个添加，某一项失败不会导致整个安装失败
    await Promise.all(CORE_FILES.map(async (url) => {
      try {
        const res = await fetch(url, { cache: "reload" });
        if (res && res.ok) await cache.put(url, res);
      } catch (e) { /* 离线时跳过，由已存在的旧缓存兜底 */ }
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.map((k) => {
      if (k.indexOf("pop-core-") === 0 && k !== CORE_CACHE) return caches.delete(k);
      return null;
    }));
    await self.clients.claim();
  })());
});

self.addEventListener("message", (event) => {
  if (event.data === "SKIP_WAITING") self.skipWaiting();
});

async function networkFirst(request, cacheName) {
  try {
    const res = await fetch(request, { cache: "no-store" });
    if (res && res.ok) {
      const cache = await caches.open(cacheName);
      cache.put(request, res.clone());
    }
    return res;
  } catch (e) {
    const cache = await caches.open(cacheName);
    const hit = await cache.match(request, { ignoreSearch: true });
    if (hit) return hit;
    if (request.mode === "navigate") {
      const idx = await cache.match("./index.html") || await cache.match("./");
      if (idx) return idx;
    }
    return new Response("离线状态下暂无此内容", {
      status: 503,
      headers: { "Content-Type": "text/plain; charset=utf-8" }
    });
  }
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // 1) 图片：缓存优先，按需缓存（看过才离线可用）
  if (url.pathname.indexOf("/assets/images/") !== -1 || url.pathname.indexOf("/assets/thumbs/") !== -1) {
    event.respondWith((async () => {
      const cache = await caches.open(IMG_CACHE);
      const hit = await cache.match(request);
      if (hit) return hit;
      try {
        const res = await fetch(request);
        if (res && res.ok) cache.put(request, res.clone());
        return res;
      } catch (e) {
        return new Response("", { status: 504 });
      }
    })());
    return;
  }

  // 2) 导航 / 数据：网络优先（拿到最新内容），失败回退缓存
  if (request.mode === "navigate" || url.pathname.endsWith("/data/kb-data.js")) {
    event.respondWith(networkFirst(request, CORE_CACHE));
    return;
  }

  // 3) 其它同源静态资源：缓存优先 + 后台更新
  event.respondWith((async () => {
    const cache = await caches.open(CORE_CACHE);
    const hit = await cache.match(request, { ignoreSearch: true });
    const network = fetch(request).then(async (res) => {
      if (res && res.ok) {
        try { await cache.put(request, res.clone()); } catch (e) {}
      }
      return res;
    }).catch(() => null);
    if (hit) {
      event.waitUntil(network);
      return hit;
    }
    const res = await network;
    if (res) return res;
    return new Response("离线状态下暂无此资源", {
      status: 503,
      headers: { "Content-Type": "text/plain; charset=utf-8" }
    });
  })());
});
