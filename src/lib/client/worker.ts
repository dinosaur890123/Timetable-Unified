/**
 * Starts the service worker, which lets the app open without a connection. A new version is fetched in the background and
 * takes over when nobody's looking, or on the next page change, so nobody is stuck on an old one or interrupted by a new one.
 */
const CHECK_EVERY = 30 * 60_000;

let ready: ServiceWorker | null = null;

/** Hands over to a waiting version. The page reloads itself once that's done. */
const takeOver = () => ready?.postMessage("take-over");

/** Called on every page change. True if a new version is taking over, in which case the browser should do the navigating. */
export const newVersionWaiting = () => ready !== null;

export const startWorker = () => {
  if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
  const { serviceWorker } = navigator;
  // The first worker a page gets isn't a new version, so there's nothing to reload for.
  let controlled = Boolean(serviceWorker.controller);
  let reloading = false;
  serviceWorker.addEventListener("controllerchange", () => {
    if (!controlled) {
      controlled = true;
      return;
    }
    if (reloading) return;
    reloading = true;
    window.location.reload();
  });

  const start = async () => {
    const registration = await serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
    const note = () => {
      if (!registration.waiting || !serviceWorker.controller) return;
      ready = registration.waiting;
      if (document.hidden) takeOver();
    };
    note();
    registration.addEventListener("updatefound", () => registration.installing?.addEventListener("statechange", note));
    let checked = Date.now();
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) return takeOver();
      if (Date.now() - checked < CHECK_EVERY) return;
      checked = Date.now();
      registration.update().catch(() => {});
    });
  };
  // After the page has loaded, so it never competes with it.
  const later = () => void start().catch(() => {});
  if (document.readyState === "complete") later();
  else window.addEventListener("load", later, { once: true });
};
