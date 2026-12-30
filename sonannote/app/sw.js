const C="sonan-web-v1";
self.addEventListener("install",e=>e.waitUntil(caches.open(C).then(c=>c.addAll([".","index.html","icon-512.png","manifest.webmanifest"])).then(()=>self.skipWaiting())));
self.addEventListener("fetch",e=>e.respondWith(caches.match(e.request).then(r=>r||fetch(e.request).then(res=>{const cp=res.clone();caches.open(C).then(c=>c.put(e.request,cp));return res}))));
