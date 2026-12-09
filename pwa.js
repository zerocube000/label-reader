
if ("serviceWorker" in navigator) {
  window.addEventListener("load", async () => {
    try {
      const registration =
        await navigator.serviceWorker.register(
          "./service-worker.js", {updateViaCache:"none"}
        );

      registration.update().catch(()=>{});
      console.log(
        "PWA Service Worker 註冊成功：",
        registration.scope
      );
    } catch (error) {
      console.error(
        "PWA Service Worker 註冊失敗：",
        error
      );
    }
  });
} else {
  console.warn(
    "目前瀏覽器不支援 Service Worker。"
  );
}
