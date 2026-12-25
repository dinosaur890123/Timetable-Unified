/**
 * Starts the service worker, which lets the app open without a connection (worker-source.ts). A new version is fetched in the
 * background and takes over while nobody's looking, so nobody is stuck on an old one or interrupted by a new one.
 */
const CHECK_EVERY = 30 * 60_000;

/** Something here would be lost in a reload. Put `data-unsaved` on anything that isn't a text box and should count. */
const busy = () =>
  Boolean(document.querySelector("dialog[open], [data-unsaved]")) ||
  [...document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input:not([type="checkbox"], [type="radio"], [type="hidden"]), textarea')].some((el) => el.value !== "");

export const startWorker = () => {
  if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
  const { serviceWorker } = navigator;
  let waiting: ServiceWorker | null = null;
  /** Another version is in charge now, so this page is from the old one. */
  let stale = false;
  // The first worker a page gets isn't a new version, so there's nothing to reload for.
  let controlled = Boolean(serviceWorker.controller);

  const settle = () => {
    if (!document.hidden || busy()) return;
    if (stale) window.location.reload();
    else waiting?.postMessage("take-over");
  };
  serviceWorker.addEventListener("controllerchange", () => {
    if (!controlled) {
      controlled = true;
      return;
    }
    stale = true;
    settle();
  });

  const start = async () => {
    const registration = await serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
    const note = () => {
      if (!registration.waiting || !serviceWorker.controller) return;
      waiting = registration.waiting;
      settle();
    };
    note();
    registration.addEventListener("updatefound", () => registration.installing?.addEventListener("statechange", note));
    let checked = Date.now();
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) return settle();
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
