/* TikTok Shop POP 知识库 · PWA 辅助
 * - 注册 service worker（离线缓存）
 * - 提供「安装到主屏幕」入口：Android 走 beforeinstallprompt，iOS 给出 Safari 添加步骤
 * - 请求持久化存储，降低系统回收缓存概率
 */
(function () {
  "use strict";

  var btn = document.getElementById("installBtn");
  var standalone = false;
  try {
    standalone = window.matchMedia("(display-mode: standalone)").matches ||
      window.navigator.standalone === true;
  } catch (e) {}

  var deferred = null;
  var ua = navigator.userAgent || "";
  var isIOS = /iPhone|iPad|iPod/i.test(ua) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

  function showBtn() { if (btn) btn.hidden = false; }
  function hideBtn() { if (btn) btn.hidden = true; }

  function guide() {
    if (isIOS) {
      window.alert(
        "在 Safari 中安装到主屏幕：\n\n" +
        "1. 点底部中间的「分享」按钮（方框带向上箭头）\n" +
        "2. 往下滑，选「添加到主屏幕」\n" +
        "3. 右上角点「添加」\n\n" +
        "之后从主屏幕的 POP 知识库图标打开，即可离线使用。"
      );
    } else if (/Android/i.test(ua)) {
      window.alert(
        "在 Chrome 中安装：\n\n" +
        "1. 点右上角「⋮」菜单\n" +
        "2. 选「安装应用」或「添加到主屏幕」\n" +
        "3. 确认添加\n\n" +
        "之后从主屏幕的 POP 知识库图标打开，即可离线使用。"
      );
    } else {
      window.alert(
        "在支持的浏览器里，地址栏右侧会出现「安装」图标；\n" +
        "也可以在浏览器菜单里选「安装应用 / 添加到主屏幕」。"
      );
    }
  }

  window.addEventListener("beforeinstallprompt", function (e) {
    e.preventDefault();
    deferred = e;
    showBtn();
  });

  window.addEventListener("appinstalled", function () { hideBtn(); });

  if (btn) {
    btn.addEventListener("click", function () {
      if (deferred) {
        deferred.prompt();
        try {
          deferred.userChoice.then(function () { deferred = null; hideBtn(); })
            .catch(function () { deferred = null; });
        } catch (e) { deferred = null; }
        return;
      }
      guide();
    });
  }

  if (!standalone && isIOS) showBtn();

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", function () {
      navigator.serviceWorker.register("./sw.js").then(function (reg) {
        console.log("[PWA] service worker registered:", reg.scope);
      }).catch(function (err) {
        console.warn("[PWA] service worker registration failed:", err);
      });
    });

    // 新版本 Service Worker 接管时自动刷新一次，避免新旧缓存混用
    var swRefreshed = false;
    navigator.serviceWorker.addEventListener("controllerchange", function () {
      if (swRefreshed) return;
      swRefreshed = true;
      window.location.reload();
    });
  }

  if (navigator.storage && navigator.storage.persist) {
    try { navigator.storage.persist().catch(function () {}); } catch (e) {}
  }


  // ---------- 手动/自动检查更新 ----------
  var checkBtn = document.getElementById("checkUpdateBtn");
  function currentSyncTime() {
    try { return (window.__ML_KB__ && window.__ML_KB__.meta && window.__ML_KB__.meta.syncTime) || ""; }
    catch (e) { return ""; }
  }

  async function fetchRemoteSyncInfo() {
    var res = await fetch("data/sync_info.json?ts=" + Date.now(), { cache: "no-store" });
    if (!res.ok) throw new Error("HTTP " + res.status);
    return await res.json();
  }

  if (checkBtn) {
    checkBtn.addEventListener("click", async function () {
      var oldText = checkBtn.innerHTML;
      checkBtn.disabled = true;
      checkBtn.textContent = "正在检查更新…";
      try {
        var info = await fetchRemoteSyncInfo();
        var cur = currentSyncTime();
        var latest = info.sync_time || "";
        if (latest && latest !== cur) {
          var go = window.confirm(
            "发现新版本（官网内容已更新）\n\n" +
            "当前数据：" + (cur || "未知") + "\n" +
            "最新数据：" + latest + "\n\n" +
            "是否立即加载最新内容？");
          if (go) {
            var u = new URL(location.href);
            u.searchParams.set("_u", Date.now());
            location.replace(u.toString());
            return;
          }
        } else {
          window.alert("已是最新版本\n\n数据同步时间：" + (cur || latest));
        }
      } catch (err) {
        window.alert("检查更新失败：当前可能离线，或网络异常。\n" + (err && err.message ? err.message : err));
      } finally {
        checkBtn.disabled = false;
        checkBtn.innerHTML = oldText;
      }
    });
  }

  // 每次打开/登录时：静默对比一下服务器上的同步时间，有更新就自动重载一次
  async function autoCheckOnOpen() {
    try {
      var info = await fetchRemoteSyncInfo();
      var latest = info.sync_time || "";
      var cur = currentSyncTime();
      if (latest && cur && latest !== cur) {
        var key = "pop-kb-auto-reload";
        if (sessionStorage.getItem(key) !== latest) {
          sessionStorage.setItem(key, latest);
          location.reload();
        }
      }
    } catch (e) { /* 离线：忽略 */ }
  }
  window.addEventListener("load", function () { setTimeout(autoCheckOnOpen, 1500); });

})();
