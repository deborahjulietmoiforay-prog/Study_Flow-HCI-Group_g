// Central Application Store

export const store = {
  user: null,
  capabilities: {
    geminiConfigured: false,
    smtpConfigured: false,
    pushConfigured: false
  },
  route: "dashboard",
  modules: [],
  tasks: [],
  sessions: [],
  focusLogs: [],
  notes: [],
  flashcards: [],
  quizzes: [],
  notifications: [],
  chatHistory: [],
  feedback: { responses: [], count: 0, average: null },
  analytics: null
};

const listeners = new Set();

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function notify(topic = "all") {
  listeners.forEach((fn) => {
    try { fn(topic, store); } catch (e) { console.error(e); }
  });
}

export function getModuleById(id) {
  return store.modules.find((m) => m.id === id) || null;
}

export function clearStoreOnLogout() {
  store.user = null;
  store.modules = [];
  store.tasks = [];
  store.sessions = [];
  store.focusLogs = [];
  store.notes = [];
  store.flashcards = [];
  store.quizzes = [];
  store.notifications = [];
  store.chatHistory = [];
  store.feedback = { responses: [], count: 0, average: null };
  store.analytics = null;
  notify("auth");
}
