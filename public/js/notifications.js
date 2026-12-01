// StudyFlow Smart Reminder & Notification Centre

import { api } from "./api.js";
import { store, notify } from "./state.js";
import { playTone } from "./a11y.js";
import { esc, toast } from "./ui.js";

let reminderTimer = null;

export function startReminderPolling() {
  stopReminderPolling();
  const runCheck = async () => {
    if (!store.user || !navigator.onLine) return;
    try {
      const res = await api("/api/notifications/check-reminders", {
        method: "POST",
        body: { tzOffset: new Date().getTimezoneOffset() },
        queueIfOffline: false
      });
      if (res.created && res.created.length) {
        const fresh = await api("/api/notifications");
        store.notifications = fresh.notifications || [];
        notify("notifications");
        for (const n of res.created) {
          toast(`${n.title}: ${n.body}`);
          playTone("chime");
          if ("Notification" in window && Notification.permission === "granted" && store.user?.notifPrefs?.browser) {
            try { new Notification(n.title, { body: n.body, icon: "/icons/icon.svg" }); } catch {}
          }
          if (navigator.vibrate) {
            try { navigator.vibrate([120, 80, 120]); } catch {}
          }
        }
      }
    } catch {}
  };
  runCheck();
  reminderTimer = setInterval(runCheck, 60000);
}

export function stopReminderPolling() {
  if (reminderTimer) { clearInterval(reminderTimer); reminderTimer = null; }
}

export function renderNotifications(navigate) {
  const el = document.getElementById("view-notifications");
  if (!el) return;

  const perm = "Notification" in window ? Notification.permission : "unsupported";
  const prefs = store.user?.notifPrefs || { inApp: true, browser: false, email: false, reminderLeadMins: 15 };
  const unread = store.notifications.filter((n) => !n.is_read).length;

  el.innerHTML = `
    <div class="page-header">
      <div>
        <h2 id="h-notifications" tabindex="-1">Notifications &amp; Reminders</h2>
        <p class="muted small">Stay on top of upcoming study sessions, missed sessions, and approaching deadlines.</p>
      </div>
      <div class="page-header-actions">
        <button type="button" id="btnMarkAllRead" class="btn sm" ${unread ? "" : "disabled"}>Mark all read (${unread})</button>
        <button type="button" id="btnClearNotifs" class="btn sm danger" ${store.notifications.length ? "" : "disabled"}>Clear all</button>
      </div>
    </div>

    <div class="grid-main-side">
      <div class="card">
        <div class="card-header">
          <h3 class="card-title">Notification Feed</h3>
          <button type="button" id="btnCheckNow" class="btn sm soft">Check reminders now</button>
        </div>
        ${store.notifications.length ? `
          <ul class="item-list">
            ${store.notifications.map((n) => `
              <li class="item-row" style="${n.is_read ? "opacity:0.72;" : "background:var(--primary-soft);padding:12px;border-radius:10px;margin-bottom:6px;"}">
                <div class="item-body">
                  <div class="item-title">${n.is_read ? "" : "● "}${esc(n.title)}</div>
                  <p class="small" style="margin:4px 0 6px;">${esc(n.body)}</p>
                  <div class="item-meta">
                    <span class="badge ${n.kind === "missed" ? "bad" : n.kind === "deadline" ? "warn" : "primary"}">${esc(n.kind)}</span>
                    <span>${new Date(n.created_at).toLocaleString()}</span>
                  </div>
                </div>
                <div class="item-actions">
                  ${n.link_route ? `<button type="button" class="btn sm js-notif-go" data-route="${esc(n.link_route)}" data-id="${esc(n.id)}">Open</button>` : ""}
                  ${!n.is_read ? `<button type="button" class="btn sm js-notif-read" data-id="${esc(n.id)}">Read</button>` : ""}
                </div>
              </li>
            `).join("")}
          </ul>
        ` : `<div class="empty-state"><p>You're all caught up! No notifications right now.</p></div>`}
      </div>

      <div class="card">
        <h3 class="card-title" style="margin-bottom:10px;">Reminder Channels &amp; Permissions</h3>
        <div class="info-banner ${perm === "granted" ? "good" : "warn"}">
          <strong>Browser Notifications:</strong>
          ${perm === "granted"
            ? "Permission granted. StudyFlow can alert you even when this tab is in the background."
            : perm === "denied"
            ? "Permission was blocked in your browser settings. Enable notifications in your browser site settings to receive desktop alerts."
            : perm === "unsupported"
            ? "This browser does not support desktop notifications. In-app visual notifications remain active."
            : "Click below to request browser notification permission. StudyFlow never sends alerts without your consent."}
          <div style="margin-top:8px;display:flex;gap:8px;flex-wrap:wrap;">
            ${perm === "default" ? `<button type="button" id="btnReqBrowserNotif" class="btn sm primary">Enable browser notifications</button>` : ""}
            ${perm === "granted" ? `<button type="button" id="btnTestBrowserNotif" class="btn sm">Send test alert</button>` : ""}
          </div>
        </div>

        <div class="info-banner">
          <strong>Email &amp; Push Delivery Status:</strong><br>
          <span class="small">
            • Email reminders: <strong>${store.capabilities.smtpConfigured ? "Configured (SMTP ready)" : "Not configured in .env (in-app reminders active)"}</strong><br>
            • Web Push: <strong>${store.capabilities.pushConfigured ? "Configured (VAPID ready)" : "Not configured in .env"}</strong>
          </span>
        </div>

        <form id="notifPrefsForm">
          <label class="check-row"><input id="npInApp" type="checkbox" ${prefs.inApp !== false ? "checked" : ""}><span>In-app visual notifications (hearing-accessible)</span></label>
          <label class="check-row"><input id="npBrowser" type="checkbox" ${prefs.browser ? "checked" : ""} ${perm !== "granted" ? "disabled" : ""}><span>Browser desktop notifications</span></label>
          <label class="check-row"><input id="npEmail" type="checkbox" ${prefs.email ? "checked" : ""} ${!store.capabilities.smtpConfigured ? "disabled" : ""}><span>Email reminders ${store.capabilities.smtpConfigured ? "" : "(requires SMTP in .env)"}</span></label>
          <div class="field" style="margin-top:8px;">
            <label for="npLead">Default reminder lead time</label>
            <select id="npLead">
              ${[5, 10, 15, 30, 60].map((m) => `<option value="${m}" ${(prefs.reminderLeadMins || 15) === m ? "selected" : ""}>${m} minutes before</option>`).join("")}
            </select>
          </div>
          <button type="submit" class="btn primary sm">Save preferences</button>
        </form>
      </div>
    </div>
  `;

  document.getElementById("btnCheckNow")?.addEventListener("click", async () => {
    const res = await api("/api/notifications/check-reminders", { method: "POST", body: { tzOffset: new Date().getTimezoneOffset() } });
    const fresh = await api("/api/notifications");
    store.notifications = fresh.notifications || [];
    notify("notifications");
    renderNotifications(navigate);
    toast(res.created?.length ? `${res.created.length} new reminder(s) generated.` : "Checked — no new reminders due right now.");
  });

  document.getElementById("btnMarkAllRead")?.addEventListener("click", async () => {
    await api("/api/notifications/read-all", { method: "POST" });
    store.notifications.forEach((n) => { n.is_read = 1; });
    notify("notifications");
    renderNotifications(navigate);
    toast("All notifications marked as read.");
  });

  document.getElementById("btnClearNotifs")?.addEventListener("click", async () => {
    await api("/api/notifications", { method: "DELETE" });
    store.notifications = [];
    notify("notifications");
    renderNotifications(navigate);
    toast("Notifications cleared.");
  });

  el.querySelectorAll(".js-notif-read").forEach((btn) => {
    btn.addEventListener("click", async () => {
      await api(`/api/notifications/${btn.dataset.id}`, { method: "PATCH" });
      const n = store.notifications.find((x) => x.id === btn.dataset.id);
      if (n) n.is_read = 1;
      notify("notifications");
      renderNotifications(navigate);
    });
  });

  el.querySelectorAll(".js-notif-go").forEach((btn) => {
    btn.addEventListener("click", async () => {
      await api(`/api/notifications/${btn.dataset.id}`, { method: "PATCH" });
      const n = store.notifications.find((x) => x.id === btn.dataset.id);
      if (n) n.is_read = 1;
      notify("notifications");
      navigate(btn.dataset.route);
    });
  });

  document.getElementById("btnReqBrowserNotif")?.addEventListener("click", async () => {
    if (!("Notification" in window)) return;
    const res = await Notification.requestPermission();
    if (res === "granted") {
      const updated = { ...prefs, browser: true };
      const p = await api("/api/profile", { method: "PATCH", body: { notifPrefs: updated } });
      store.user = p.user;
      toast("Browser notifications enabled!");
    } else {
      toast("Browser notification permission was not granted.");
    }
    renderNotifications(navigate);
  });

  document.getElementById("btnTestBrowserNotif")?.addEventListener("click", () => {
    try { new Notification("StudyFlow Reminder Test", { body: "Your browser notifications are working!", icon: "/icons/icon.svg" }); } catch {}
    toast("Test browser notification sent.");
  });

  document.getElementById("notifPrefsForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const updated = {
      inApp: document.getElementById("npInApp").checked,
      browser: document.getElementById("npBrowser").checked,
      email: document.getElementById("npEmail").checked,
      reminderLeadMins: Number(document.getElementById("npLead").value) || 15
    };
    const res = await api("/api/profile", { method: "PATCH", body: { notifPrefs: updated } });
    store.user = res.user;
    playTone("success");
    toast("Notification preferences saved.");
  });
}
