
const CACHE_NAME = "label-reader-v3";

// 第一階段先快取網頁基本資源。
// 不在這裡加入 OCR 模型，以免首次安裝時快取失敗。
const APP_SHELL = [
  "./",
  "./index.html",
  "./style.css",
  "./app.js",
  "./labels.js",
  "./maintain.html",
  "./maintain.js"
];

// 安裝 Service Worker 時，快取基本網頁資源
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      const results = await Promise.allSettled(
        APP_SHELL.map((url) => cache.add(url))
      );

      const failed = results
        .map((result, index) => ({
          result,
          url: APP_SHELL[index]
        }))
        .filter((item) => item.result.status === "rejected");

      if (failed.length > 0) {
        console.warn(
          "部分資源未能加入快取：",
          failed.map((item) => item.url)
        );
      }
    })
  );

  self.skipWaiting();
});

// 啟用新版 Service Worker 時，清除舊版本快取
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames
          .filter((name) => name.startsWith("label-reader-"))
          .filter((name) => name !== CACHE_NAME)
          .map((name) => caches.delete(name))
      );
    })
  );

  self.clients.claim();
});

// 處理網頁資源請求
self.addEventListener("fetch", (event) => {
  const request = event.request;

  // 只處理 GET 請求
  if (request.method !== "GET") {
    return;
  }

  const url = new URL(request.url);

  // 不攔截其他網域的資源
  if (url.origin !== self.location.origin) {
    return;
  }

  // 網頁導覽採用 Network First
  // 網路失敗時，再使用已快取的 index.html
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();

            caches.open(CACHE_NAME).then((cache) => {
              cache.put("./index.html", copy);
            });
          }

          return response;
        })
        .catch(async () => {
          return (
            await caches.match("./index.html")
          ) || Response.error();
        })
    );

    return;
  }

  // 程式與樣式優先更新，避免新版 HTML 配到舊版 JS。
  if (/\.(?:js|css|html)$/.test(url.pathname)) {
    event.respondWith(fetch(request).then(async response=>{
      if(response.ok){const cache=await caches.open(CACHE_NAME);await cache.put(request,response.clone());}
      return response;
    }).catch(async()=>await caches.match(request)||Response.error()));
    return;
  }

  // 其他同網域資源採用 Cache First
  event.respondWith(
    caches.match(request).then((cachedResponse) => {
      if (cachedResponse) {
        return cachedResponse;
      }

      return fetch(request).then((response) => {
        if (response.ok) {
          const copy = response.clone();

          caches.open(CACHE_NAME).then((cache) => {
            cache.put(request, copy);
          });
        }

        return response;
      });
    })
  );
});
