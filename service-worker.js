const CACHE_NAME = "hrz-invoice-pwa-v3";
const ASSETS = [
  "./",
  "./index.html",
  "./styles.css?v=2",
  "./app.js?v=3",
  "./manifest.webmanifest",
  "./vendor/jspdf.umd.min.js",
  "./assets/fonts/NanumGothic-Regular.ttf",
  "./assets/prices.default.json",
  "./assets/stamp.default.png",
  "./assets/icons/icon-192.png",
  "./assets/icons/icon-512.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;

  // 온라인일 때는 GitHub의 최신 파일을 먼저 사용합니다.
  // 네트워크가 끊긴 경우에만 캐시된 파일을 사용합니다.
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (response && response.status === 200) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
        }
        return response;
      })
      .catch(async () => {
        const cached = await caches.match(event.request);
        if (cached) return cached;
        if (event.request.mode === "navigate") return caches.match("./index.html");
        throw new Error("offline");
      })
  );
});
