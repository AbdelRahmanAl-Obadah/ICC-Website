import { logResourceOpen } from "./firebase-init.js";

function trackResourceOpen(event) {
  const anchor = event.target.closest?.(".resource-link[href], [data-course-resource][href], details a[href]");
  if (!anchor || (event.type === "auxclick" && event.button !== 1)) return;
  const destination = new URL(anchor.href);
  if (!["http:", "https:"].includes(destination.protocol) || destination.origin === location.origin) return;
  void logResourceOpen({ link_domain: destination.hostname, outbound: true })
    .catch((error) => console.warn("[ICC] Resource event unavailable:", error));
}

document.addEventListener("click", trackResourceOpen, { passive: true });
document.addEventListener("auxclick", trackResourceOpen, { passive: true });
