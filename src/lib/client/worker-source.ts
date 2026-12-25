/**
 * The service worker, as text. Small enough to read in one go:
 *
 * - Each version keeps its own copy of the app's pages and everything they load, fetched together when it's installed. Pages come
 *   from that copy, so the app opens at once and a page never meets scripts from a different version.
 * - A new version installs in the background and waits. The page tells it to take over when nobody's looking (worker.ts), and the old
 *   copy is thrown away. If anything's missing from the copy it goes to the network, so an old version can't trap anyone.
 * - It never touches /api, signing in, admin, the landing page, or anything that isn't a GET.
 *
 * The pages it keeps hold nothing about anyone: they're the same empty shell for every student, filled in from localStorage.
 */

/** Pages that work without a connection. */
export const APP_PAGES = ["/today", "/week", "/tasks", "/settings"];

export const workerSource = (version: string) => `"use strict";
const CACHE = ${JSON.stringify(`synchron-${version}`)};
const PAGES = ${JSON.stringify(APP_PAGES)};

// A page is only worth keeping if it's really that page, and not a trip to sign in.
const good = (response) => response.ok && !response.redirected && response.type === "basic";

const keepPage = async (cache, page) => {
  const response = await fetch(page, { cache: "no-store", credentials: "same-origin" });
  if (!good(response)) return;
  const html = await response.clone().text();
  const files = new Set(html.match(/\\/_next\\/static\\/[^"'\\\\\\s)<>]+/g) || []);
  await Promise.all([...files].map(async (file) => {
    if (await cache.match(file)) return;
    const asset = await fetch(file).catch(() => null);
    if (asset && asset.ok) await cache.put(file, asset);
  }));
  await cache.put(page, response);
};

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // One page failing doesn't stop the rest. Whatever's missing comes from the network.
    for (const page of PAGES) await keepPage(cache, page).catch(() => {});
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) if (name.startsWith("synchron-") && name !== CACHE) await caches.delete(name);
    await self.clients.claim();
  })());
});

self.addEventListener("message", (event) => {
  if (event.data === "take-over") self.skipWaiting();
});

const cacheFirst = async (request, key) => {
  const cache = await caches.open(CACHE);
  const kept = await cache.match(key);
  if (kept) return kept;
  const response = await fetch(request);
  if (good(response)) await cache.put(key, response.clone());
  return response;
};

/** For the bits of pages the router fetches as you move around. Fresh if there's a connection, the last one if not. */
const networkFirst = async (request) => {
  const cache = await caches.open(CACHE);
  try {
    const response = await fetch(request);
    if (good(response)) await cache.put(request.url, response.clone());
    return response;
  } catch (error) {
    const kept = await cache.match(request.url);
    if (kept) return kept;
    throw error;
  }
};

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/_next/static/")) return event.respondWith(cacheFirst(request, url.pathname));
  if (!PAGES.includes(url.pathname)) return;
  if (request.mode === "navigate") return event.respondWith(cacheFirst(request, url.pathname));
  if (url.searchParams.has("_rsc")) event.respondWith(networkFirst(request));
});
`;
