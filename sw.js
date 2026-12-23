/* TikTok Shop POP 知识库 · PWA Service Worker (v3: 快速打开)
 *
 *  - CORE 缓存：html / css / js / 图标 / kb-data.js（拆分后只有 ~1-2MB）→ 安装时预缓存
 *  - DATA 缓存：data/content-<moduleId>.js（按模块的正文）→ 首次需要时下载并缓存，此后秒开
 *  - IMG 缓存：assets/images/*.webp → 看过哪张缓存哪张（跨版本保留）
 *  - 导航请求：网络优先（index.html 很小），断网回退缓存
 *  - kb-data.js / content-*.js：缓存优先（不再每次打开都等网络）
 *  - 数据更新靠 SW_BUILD 变化（bump_sw.py）触发新缓存，旧缓存自动清理
 */
const SW_BUILD = "pop-kb-20261223-225851";
const CORE_CACHE = "pop-core-" + SW_BUILD;
const DATA_CACHE = "pop-data-" + SW_BUILD;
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
    await Promise.all(CORE_FILES.map(async (url) => {
      try {
        const res = await fetch(url, { cache: "reload" });
        if (res && res.ok) await cache.put(url, res);
      } catch (e) { /* 离线时跳过 */ }
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.map((k) => {
      const oldCore = k.indexOf("pop-core-") === 0 && k !== CORE_CACHE;
      const oldData = k.indexOf("pop-data-") === 0 && k !== DATA_CACHE;
      if (oldCore || oldData) return caches.delete(k);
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
      const idx = (await cache.match("./index.html")) || (await cache.match("./"));
      if (idx) return idx;
    }
    return new Response("离线状态下暂无此内容", {
      status: 503,
      headers: { "Content-Type": "text/plain; charset=utf-8" }
    });
  }
}

// 先看缓存（秒开），没命中再走网络并写入缓存
async function cacheFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(request, { ignoreSearch: true });
  if (hit) return hit;
  try {
    const res = await fetch(request);
    if (res && res.ok) {
      try { await cache.put(request, res.clone()); } catch (e) {}
    }
    return res;
  } catch (e) {
    return new Response("离线状态下暂无此资源", {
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

  // 1) 图片：缓存优先，按需缓存
  if (url.pathname.indexOf("/assets/images/") !== -1) {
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

  // 2) 按模块正文 chunk：缓存优先，没看过才下载
  if (url.pathname.indexOf("/data/content-") !== -1) {
    event.respondWith(cacheFirst(request, DATA_CACHE));
    return;
  }

  // 3) kb-data.js（轻量索引）：缓存优先
  if (url.pathname.endsWith("/data/kb-data.js")) {
    event.respondWith(cacheFirst(request, CORE_CACHE));
    return;
  }

  // 4) 页面导航：网络优先（index.html 很小），失败回退缓存
  if (request.mode === "navigate") {
    event.respondWith(networkFirst(request, CORE_CACHE));
    return;
  }

  // 5) 其它同源静态资源：缓存优先 + 后台更新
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
