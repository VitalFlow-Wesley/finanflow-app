const CACHE_NAME = "finanflow-pwa-v9";
// Nunca guardar HTML no lugar de imagem/script: numa troca de versao isso
// envenenava o cache e a logo da abertura quebrava ate limpar o aparelho.
const tipoEsperado = (pathname) => {
  if (/\.(png|webp|jpe?g|gif|svg|ico)$/.test(pathname)) return "image/";
  if (/\.css$/.test(pathname)) return "text/css";
  if (/\.js$/.test(pathname)) return "javascript";
  return "";
};
const respostaServe = (request, response) => {
  if (!response || !response.ok) return false;
  const esperado = tipoEsperado(new URL(request.url).pathname);
  if (!esperado) return true;
  return (response.headers.get("content-type") || "").includes(esperado);
};
const guardar = async (request, response) => {
  if (!respostaServe(request, response)) return;
  await caches.open(CACHE_NAME).then(cache => cache.put(request, response.clone())).catch(() => undefined);
};
const doCache = async (request) => {
  const cached = await caches.match(request);
  if (!cached) return undefined;
  if (respostaServe(request, cached)) return cached;
  await caches.open(CACHE_NAME).then(cache => cache.delete(request)).catch(() => undefined);
  return undefined;
};
const APP_SHELL = [
  "/",
  "/manifest.webmanifest",
  "/abertura/logo-transparente-v2.webp",
  "/icons/finanflow-180.png",
  "/icons/finanflow-192.png",
  "/icons/finanflow-512.png",
  "/icons/finanflow-maskable-512.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)).catch(() => undefined));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin || url.pathname.startsWith("/api/") || url.pathname === "/version.json") return;

  // Versioned build assets are immutable: avoid a network round trip on each opening.
  if (/^\/assets\/.+-[A-Za-z0-9_-]{8,}\.(js|css|woff2?|png|webp|svg)$/.test(url.pathname)) {
    event.respondWith(doCache(request).then(async cached => {
      if (cached) return cached;
      const response = await fetch(request);
      await guardar(request, response);
      return response;
    }));
    return;
  }
  // Only navigations may fall back to the HTML shell. Never return HTML for missing scripts.
  if (request.mode === "navigate" || url.pathname.endsWith(".html")) {
    event.respondWith(fetch(request, { cache: "no-store" }).then(response => {
      if (response.ok) caches.open(CACHE_NAME).then(cache => cache.put(request, response.clone())).catch(() => undefined);
      return response;
    }).catch(() => caches.match(request).then(cached => cached || caches.match("/"))));
    return;
  }

  event.respondWith(
    doCache(request).then((cached) => cached || fetch(request).then(async (response) => {
      await guardar(request, response);
      return response;
    }))
  );
});

// Relatórios inteligentes: o aviso traz o título, o id e o resumo curto (entrou, saiu, saldo e o que vence).
const REPORT_TITLES = ["Relatório diário", "Relatório semanal", "Relatório mensal"];
self.addEventListener("push", (event) => {
  let data = {};
  try { data = event.data?.json() || {}; } catch { /* aviso sem conteúdo legível */ }
  const id = /^[a-f0-9]{24}$/.test(data.id) ? data.id : "";
  const title = REPORT_TITLES.includes(data.titulo) ? data.titulo : "FinanFlow";
  const body = typeof data.corpo === "string" && data.corpo ? data.corpo.slice(0, 500) : undefined;
  // renotify: repetir o aviso do mesmo relatório (aviso de teste) alerta de novo, em vez de trocar o anterior em silêncio.
  event.waitUntil(self.registration.showNotification(title, { body, icon: "/icons/finanflow-192.png", badge: "/icons/finanflow-192.png", tag: `relatorio-${id}`, renotify: true, data: { id } }));
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const id = event.notification.data?.id;
  // Os outros avisos do app (vencimentos) só abrem o app.
  event.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (windows) => {
    const open = windows[0];
    if (!open) return self.clients.openWindow(id ? `/?relatorio=${id}` : "/");
    if (id) open.postMessage({ tipo: "abrir-relatorio", id });
    return open.focus();
  }));
});
