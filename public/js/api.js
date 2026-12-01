// StudyFlow API Client with Offline Sync Queue

const QUEUE_KEY = "sf_offline_queue_v2";
const CACHE_KEY = "sf_local_cache_v2";

function loadQueue() {
  try { return JSON.parse(localStorage.getItem(QUEUE_KEY)) || []; } catch { return []; }
}

function saveQueue(q) {
  try { localStorage.setItem(QUEUE_KEY, JSON.stringify(q)); } catch {}
}

export function getPendingSyncCount() {
  return loadQueue().length;
}

export function saveLocalCache(key, data) {
  try {
    const all = JSON.parse(localStorage.getItem(CACHE_KEY) || "{}");
    all[key] = { data, savedAt: new Date().toISOString() };
    localStorage.setItem(CACHE_KEY, JSON.stringify(all));
  } catch {}
}

export function loadLocalCache(key) {
  try {
    const all = JSON.parse(localStorage.getItem(CACHE_KEY) || "{}");
    return all[key]?.data ?? null;
  } catch {
    return null;
  }
}

export function updateSyncIndicator() {
  const pill = document.getElementById("syncPill");
  const strip = document.getElementById("offlineStrip");
  const stripText = document.getElementById("offlineStripText");
  const pending = getPendingSyncCount();
  const online = navigator.onLine;

  if (!online) {
    if (pill) { pill.textContent = pending ? `Offline (${pending} queued)` : "Offline (local)"; pill.className = "badge warn"; }
    if (strip) {
      strip.hidden = false;
      stripText.textContent = pending
        ? `Offline mode: ${pending} local change(s) queued to sync when reconnected.`
        : "You are offline. Viewing locally cached data; new drafts will sync when reconnected.";
    }
  } else if (pending > 0) {
    if (pill) { pill.textContent = `Syncing (${pending})`; pill.className = "badge secondary"; }
    if (strip) {
      strip.hidden = false;
      stripText.textContent = `Back online with ${pending} unsynced local change(s).`;
    }
  } else {
    if (pill) { pill.textContent = "Synced"; pill.className = "badge good"; }
    if (strip) strip.hidden = true;
  }
}

export async function api(path, options = {}) {
  const method = (options.method || "GET").toUpperCase();
  const headers = { ...(options.headers || {}) };
  let body = options.body;
  if (body && typeof body === "object" && !(body instanceof FormData)) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(body);
  }

  try {
    const res = await fetch(path, {
      method,
      headers,
      body,
      credentials: "same-origin"
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || `Request failed (${res.status})`);
      err.status = res.status;
      err.data = data;
      throw err;
    }
    if (method === "GET") saveLocalCache(path, data);
    updateSyncIndicator();
    return data;
  } catch (err) {
    if (!navigator.onLine || err.name === "TypeError") {
      if (method === "GET") {
        const cached = loadLocalCache(path);
        updateSyncIndicator();
        if (cached) return { ...cached, _offlineCache: true };
      } else if (options.queueIfOffline !== false && !path.startsWith("/api/auth/") && !path.startsWith("/api/ai/")) {
        const q = loadQueue();
        q.push({ id: Date.now(), path, method, body: options.body || null, queuedAt: new Date().toISOString() });
        saveQueue(q);
        updateSyncIndicator();
        return { _queuedOffline: true, ok: true };
      }
    }
    throw err;
  }
}

export async function flushOfflineQueue() {
  if (!navigator.onLine) return { synced: 0, remaining: getPendingSyncCount() };
  const q = loadQueue();
  if (!q.length) { updateSyncIndicator(); return { synced: 0, remaining: 0 }; }

  const remaining = [];
  let synced = 0;
  for (const item of q) {
    try {
      const res = await fetch(item.path, {
        method: item.method,
        headers: { "Content-Type": "application/json" },
        body: item.body ? JSON.stringify(item.body) : undefined,
        credentials: "same-origin"
      });
      if (res.ok || (res.status >= 400 && res.status < 500)) {
        synced += 1;
      } else {
        remaining.push(item);
      }
    } catch {
      remaining.push(item);
    }
  }
  saveQueue(remaining);
  updateSyncIndicator();
  return { synced, remaining: remaining.length };
}
