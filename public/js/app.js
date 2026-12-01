// StudyFlow Main Application Bootstrap & Router

import { api, flushOfflineQueue, updateSyncIndicator } from "./api.js";
import { store, subscribe, clearStoreOnLogout } from "./state.js";
import {
  a11y,
  announceSR,
  applyA11y,
  cycleTheme,
  initFocusSpeech,
  loadA11y,
  playTone,
  saveA11y,
  setVoiceGuide,
  speak,
  startVoiceRecognition,
  stopSpeaking
} from "./a11y.js";
import { closeModal, hideToast, initSharedUiHandlers, toast, triggerActiveUndo } from "./ui.js";
import { openAppearanceModal } from "./appearance.js";
import { renderPublicView, setAuthSuccessHandler } from "./auth.js";
import { renderDashboard } from "./dashboard.js";
import { renderModules } from "./modules.js";
import { renderPlanner } from "./planner.js";
import { renderTasks } from "./tasks.js";
import { renderFocusRoom } from "./focus.js";
import { renderRevision } from "./revision.js";
import { renderStudyBot } from "./studybot.js";
import { renderAnalytics } from "./analytics.js";
import { renderNotifications, startReminderPolling, stopReminderPolling } from "./notifications.js";
import { renderFeedback } from "./feedback.js";
import { renderSettings } from "./settings.js";
import { renderHelp } from "./help.js";

const ROUTE_TITLES = {
  dashboard: "Dashboard",
  modules: "My Modules",
  planner: "Study Planner",
  tasks: "My Tasks",
  focus: "Focus Room",
  revision: "Revision Centre",
  studybot: "StudyBot AI",
  analytics: "Progress & Analytics",
  notifications: "Notifications",
  feedback: "Usability Feedback",
  settings: "Settings",
  help: "About & Help"
};

function closeMobileSidebar() {
  document.getElementById("sidebar")?.classList.remove("open");
  document.getElementById("sidebarBackdrop")?.classList.remove("open");
  document.getElementById("btnOpenSidebar")?.setAttribute("aria-expanded", "false");
}

function updateUserChrome() {
  const u = store.user;
  if (!u) return;
  const av = document.getElementById("sidebarAvatar");
  if (av) {
    av.innerHTML = u.avatarUrl ? `<img src="${u.avatarUrl}" alt="">` : u.fullName.charAt(0).toUpperCase();
  }
  const nm = document.getElementById("sidebarUserName");
  const uni = document.getElementById("sidebarUserUni");
  if (nm) nm.textContent = u.fullName;
  if (uni) uni.textContent = u.university || "University Student";
}

function updateBadges() {
  const pendingTasks = store.tasks.filter((t) => t.status !== "completed").length;
  const tBadge = document.getElementById("navTasksBadge");
  if (tBadge) { tBadge.textContent = String(pendingTasks); tBadge.hidden = pendingTasks === 0; }

  const unread = store.notifications.filter((n) => !n.is_read).length;
  const nBadge = document.getElementById("navNotifBadge");
  if (nBadge) { nBadge.textContent = String(unread); nBadge.hidden = unread === 0; }
}

export function navigate(route, opts = {}) {
  const target = ROUTE_TITLES[route] ? route : "dashboard";
  store.route = target;
  closeMobileSidebar();

  document.querySelectorAll(".view-panel").forEach((p) => {
    p.hidden = p.id !== `view-${target}`;
  });
  document.querySelectorAll(".nav-item, .mobile-bottom-btn").forEach((btn) => {
    const active = btn.dataset.route === target;
    btn.classList.toggle("active", active);
    if (btn.classList.contains("nav-item")) {
      if (active) btn.setAttribute("aria-current", "page");
      else btn.removeAttribute("aria-current");
    }
  });

  const titleEl = document.getElementById("topbarTitle");
  if (titleEl) titleEl.textContent = ROUTE_TITLES[target];

  renderCurrentView(opts);
  announceSR(`${ROUTE_TITLES[target]} opened.`);
}

function renderCurrentView(opts = {}) {
  switch (store.route) {
    case "dashboard": renderDashboard(navigate); break;
    case "modules": renderModules(); break;
    case "planner": renderPlanner(navigate, opts); break;
    case "tasks": renderTasks(opts); break;
    case "focus": renderFocusRoom(opts); break;
    case "revision": renderRevision(); break;
    case "studybot": renderStudyBot(navigate); break;
    case "analytics": renderAnalytics(); break;
    case "notifications": renderNotifications(navigate); break;
    case "feedback": renderFeedback(); break;
    case "settings": renderSettings(handleSignedOut); break;
    case "help": renderHelp(); break;
  }
}

async function loadAllUserData() {
  const [mods, tasks, sess, foc, notes, cards, quizzes, notifs, hist, fb] = await Promise.all([
    api("/api/modules"),
    api("/api/tasks"),
    api("/api/sessions"),
    api("/api/focus"),
    api("/api/notes"),
    api("/api/flashcards"),
    api("/api/quizzes"),
    api("/api/notifications"),
    api("/api/ai/history"),
    api("/api/feedback")
  ]);
  store.modules = mods.modules || [];
  store.tasks = tasks.tasks || [];
  store.sessions = sess.sessions || [];
  store.focusLogs = foc.logs || [];
  store.notes = notes.notes || [];
  store.flashcards = cards.flashcards || [];
  store.quizzes = quizzes.quizzes || [];
  store.notifications = notifs.notifications || [];
  store.chatHistory = hist.messages || [];
  store.feedback = fb || { responses: [], count: 0, average: null };
  updateBadges();
}

async function enterAppShell() {
  document.getElementById("publicShell").hidden = true;
  document.getElementById("appShell").hidden = false;
  updateUserChrome();
  try {
    await loadAllUserData();
  } catch (err) {
    toast("Loaded with partial offline data.");
  }
  startReminderPolling();
  navigate("dashboard");
}

function handleSignedOut() {
  stopReminderPolling();
  clearStoreOnLogout();
  document.getElementById("appShell").hidden = true;
  document.getElementById("publicShell").hidden = false;
  renderPublicView("landing");
}

function readCurrentScreenAloud() {
  if (!store.user || document.getElementById("appShell").hidden) {
    const h = document.querySelector("#publicMain h1")?.textContent || "StudyFlow";
    speak(`${h}. Press Alt plus V to toggle Voice Guide, or Tab to move through the page.`, { force: true, sr: true });
    return;
  }
  const activePanel = document.getElementById(`view-${store.route}`);
  const heading = activePanel?.querySelector("h2")?.textContent || ROUTE_TITLES[store.route];
  const pending = store.tasks.filter((t) => t.status !== "completed").length;
  const upcomingSess = store.sessions.filter((s) => s.status === "scheduled").length;
  speak(`${heading}. You have ${upcomingSess} scheduled study sessions and ${pending} pending academic tasks.`, { force: true, sr: true });
}

function handleVoiceCommand(transcript) {
  const q = transcript.toLowerCase();
  if (/stop speaking|quiet|silence/.test(q)) return stopSpeaking();
  if (/read page|read screen/.test(q)) return readCurrentScreenAloud();
  if (/high contrast/.test(q)) { a11y.highContrast = !a11y.highContrast; saveA11y(); applyA11y(); return toast("High contrast toggled."); }
  if (/dark mode/.test(q)) { a11y.theme = "dark"; saveA11y(); applyA11y(); return toast("Dark mode enabled."); }
  if (/light mode/.test(q)) { a11y.theme = "light"; saveA11y(); applyA11y(); return toast("Light mode enabled."); }
  if (!store.user) return toast(`Heard "${transcript}". Please sign in first.`);

  if (/dashboard|home/.test(q)) return navigate("dashboard");
  if (/module/.test(q)) return navigate("modules");
  if (/planner|schedule|calendar/.test(q)) return navigate("planner");
  if (/task|deadline|assignment/.test(q)) return navigate("tasks");
  if (/focus|timer/.test(q)) return navigate("focus");
  if (/revision|notes|flashcard|quiz/.test(q)) return navigate("revision");
  if (/studybot|assistant|ai/.test(q)) return navigate("studybot");
  if (/progress|analytics|report/.test(q)) return navigate("analytics");
  if (/notification|reminder/.test(q)) return navigate("notifications");
  if (/feedback|survey|sus/.test(q)) return navigate("feedback");
  if (/setting|profile/.test(q)) return navigate("settings");
  if (/help|about/.test(q)) return navigate("help");
  toast(`Heard "${transcript}". Try saying "open planner", "open tasks", "open focus room", or "read page".`);
}

function bindGlobalEvents() {
  initSharedUiHandlers();
  initFocusSpeech();

  document.querySelectorAll(".js-appearance-btn").forEach((b) => b.addEventListener("click", openAppearanceModal));
  document.querySelectorAll(".js-voice-toggle").forEach((b) => b.addEventListener("click", () => setVoiceGuide(!a11y.voiceGuide, true)));
  document.querySelectorAll(".js-read-page").forEach((b) => b.addEventListener("click", readCurrentScreenAloud));
  document.querySelectorAll(".js-theme-toggle").forEach((b) => b.addEventListener("click", cycleTheme));
  document.getElementById("btnStopVoiceStrip")?.addEventListener("click", stopSpeaking);

  document.getElementById("btnVoiceCmd")?.addEventListener("click", () => {
    const r = startVoiceRecognition(handleVoiceCommand);
    if (!r.supported) toast(r.message);
  });

  document.getElementById("pubNavLogin")?.addEventListener("click", () => renderPublicView("login"));
  document.getElementById("pubNavSignup")?.addEventListener("click", () => renderPublicView("signup"));
  document.getElementById("brandHomeLink")?.addEventListener("click", (e) => { e.preventDefault(); renderPublicView("landing"); });

  document.querySelectorAll(".nav-item, .mobile-bottom-btn").forEach((btn) => {
    btn.addEventListener("click", () => { playTone("nav"); navigate(btn.dataset.route); });
  });
  document.getElementById("btnQuickNotif")?.addEventListener("click", () => navigate("notifications"));

  document.getElementById("btnOpenSidebar")?.addEventListener("click", () => {
    document.getElementById("sidebar")?.classList.add("open");
    document.getElementById("sidebarBackdrop")?.classList.add("open");
    document.getElementById("btnOpenSidebar")?.setAttribute("aria-expanded", "true");
  });
  document.getElementById("btnCloseSidebar")?.addEventListener("click", closeMobileSidebar);
  document.getElementById("sidebarBackdrop")?.addEventListener("click", closeMobileSidebar);

  document.getElementById("btnLogout")?.addEventListener("click", async () => {
    try { await api("/api/auth/logout", { method: "POST" }); } catch {}
    playTone("delete");
    toast("Signed out of StudyFlow.");
    handleSignedOut();
  });

  document.getElementById("btnRetrySync")?.addEventListener("click", async () => {
    const res = await flushOfflineQueue();
    if (res.synced > 0) {
      await loadAllUserData();
      renderCurrentView();
      toast(`Synced ${res.synced} offline change(s).`);
    } else {
      toast(navigator.onLine ? "All changes are up to date." : "Still offline.");
    }
  });

  window.addEventListener("online", async () => {
    updateSyncIndicator();
    const res = await flushOfflineQueue();
    if (res.synced > 0 && store.user) {
      await loadAllUserData();
      renderCurrentView();
      toast(`Back online — synced ${res.synced} queued change(s).`);
    }
  });
  window.addEventListener("offline", updateSyncIndicator);

  document.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey) return;
    if (e.altKey) {
      const k = (e.key || "").toLowerCase();
      if (k === "v") { e.preventDefault(); setVoiceGuide(!a11y.voiceGuide, true); }
      else if (k === "r") { e.preventDefault(); readCurrentScreenAloud(); }
      else if (k === "s") { e.preventDefault(); stopSpeaking(); }
      else if (k === "m") { e.preventDefault(); const r = startVoiceRecognition(handleVoiceCommand); if (!r.supported) toast(r.message); }
      else if (k === "c") { e.preventDefault(); a11y.highContrast = !a11y.highContrast; saveA11y(); applyA11y(); toast("High contrast toggled."); }
      return;
    }
    if (e.key === "Escape") {
      stopSpeaking();
      closeModal();
      hideToast();
      closeMobileSidebar();
      return;
    }
    const tag = (e.target?.tagName || "").toLowerCase();
    if (["input", "textarea", "select"].includes(tag) || !store.user) return;
    if (e.key === "u" || e.key === "U") {
      if (triggerActiveUndo()) e.preventDefault();
    }
  });

  subscribe((topic) => {
    updateBadges();
    if (topic === "user") updateUserChrome();
  });
}

async function bootstrap() {
  loadA11y();
  bindGlobalEvents();
  updateSyncIndicator();
  setAuthSuccessHandler(enterAppShell);

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  }

  try {
    const me = await api("/api/auth/me");
    store.capabilities = me.capabilities || store.capabilities;
    if (me.authenticated && me.user) {
      store.user = me.user;
      if (!me.user.onboarded) {
        document.getElementById("publicShell").hidden = false;
        document.getElementById("appShell").hidden = true;
        renderPublicView("onboarding");
      } else {
        await enterAppShell();
      }
      return;
    }
  } catch {}

  document.getElementById("appShell").hidden = true;
  document.getElementById("publicShell").hidden = false;
  renderPublicView("landing");
}

bootstrap();
