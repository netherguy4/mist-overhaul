document.documentElement.setAttribute("data-mist-overhaul-extension", "");

window.addEventListener("message", (event) => {
  if (event.source !== window || event.origin !== location.origin) return;
  const request = event.data;
  if (!request || request.type !== "mist-clan:check-extension" || request.slug !== "mist-overhaul") return;
  if (typeof request.requestId !== "string" || request.requestId.length > 64) return;
  window.postMessage({
    type: "mist-clan:extension-status",
    requestId: request.requestId,
    slug: "mist-overhaul",
    version: chrome.runtime.getManifest().version,
    manager: "Расширение"
  }, location.origin);
});
