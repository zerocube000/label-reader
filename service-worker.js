const CACHE_NAME="label-reader-20261212-opencv-alertfirst1";
const VERSION="20261212-opencv-alertfirst1";
const APP_SHELL=["./","./index.html","./style.css?v="+VERSION,"./diagnostics.js?v="+VERSION,"./app.js?v="+VERSION,"./opencv-worker.js?v="+VERSION,"./labels.js?v="+VERSION,"./pwa.js?v="+VERSION,"./nutrition.js?v="+VERSION,"./assessment.js?v="+VERSION,"./meal.js?v="+VERSION,"./manifest.webmanifest?v="+VERSION,"./icons/brand-orange.svg","./icons/brand-orange-192.png","./icons/brand-orange-512.png","./icons/brand-orange-maskable-512.png","./icons/apple-touch-orange-180.png"];
self.addEventListener("install",event=>{
  event.waitUntil((async()=>{
    const cache=await caches.open(CACHE_NAME);
    // Use the latest origin response for each versioned resource.
    await Promise.allSettled(APP_SHELL.map(async path=>{
      const request=new Request(new URL(path,self.location.href),{cache:"reload"});
      const response=await fetch(request);
      if(response.ok)await cache.put(request,response);
    }));
    await self.skipWaiting();
  })());
});
self.addEventListener("activate",event=>{
  event.waitUntil((async()=>{
    for(const name of await caches.keys())if(name.startsWith("label-reader-")&&name!==CACHE_NAME)await caches.delete(name);
    await self.clients.claim();
  })());
});
self.addEventListener("fetch",event=>{
  const request=event.request,url=new URL(request.url);
  if(request.method!=="GET"||url.origin!==self.location.origin)return;
  if(url.pathname.endsWith("/service-worker.js")||url.pathname.startsWith("/ocr-assets/"))return; // HTTP cache handles large streamed assets.
  const networkFirst=request.mode==="navigate"||/\.(js|css|html|json|csv|txt|webmanifest)$/.test(url.pathname);
  event.respondWith((async()=>{
    const cache=await caches.open(CACHE_NAME);
    if(!networkFirst){const cached=await cache.match(request);if(cached)return cached;}
    try{
      const response=await fetch(request,networkFirst?{cache:"no-cache"}:undefined);
      if(response.ok)await cache.put(request,response.clone());
      return response;
    }catch(error){
      const cached=await cache.match(request);
      if(cached)return cached;
      // Only return the exact requested navigation, never index.html for JS or CSS.
      if(request.mode==="navigate"&&(url.pathname.endsWith("/")||url.pathname.endsWith("/index.html"))){
        const index=await cache.match(new URL("./index.html",self.location.href));
        if(index)return index;
      }
      return Response.error();
    }
  })());
});
