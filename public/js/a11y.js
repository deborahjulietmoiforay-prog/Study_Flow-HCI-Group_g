// StudyFlow Accessibility & Voice Engine (WCAG 2.2 AA + Voice Guide + Audio Cues)

const A11Y_KEY = "studyflow_a11y_v2";

export const a11y = {
  theme: "system", // "light" | "dark" | "system"
  fontSize: 17, // 14..24 px
  accentId: "violet",
  customColor: "#7657E8",
  big: false,
  highContrast: false,
  reduceMotion: false,
  wideText: false,
  voiceGuide: false,
  audioCues: true,
  speechRate: 1
};

export const SOLID_ACCENTS = [
  { id: "violet", label: "Electric Violet", color: "#7657E8", darkColor: "#9176FF", bg: "#7657E8", ink: "#FFFFFF" },
  { id: "black", label: "Midnight Black", color: "#18181B", darkColor: "#E4E4E7", bg: "#18181B", darkBg: "#27272A", ink: "#FFFFFF" },
  { id: "blue", label: "Bright Blue", color: "#2563EB", darkColor: "#60A5FA", bg: "#2563EB", ink: "#FFFFFF" },
  { id: "teal", label: "Emerald Teal", color: "#0F766E", darkColor: "#2DD4BF", bg: "#0F766E", ink: "#FFFFFF" },
  { id: "coral", label: "Fresh Coral", color: "#E11D48", darkColor: "#FB7185", bg: "#E11D48", ink: "#FFFFFF" },
  { id: "amber", label: "Warm Amber", color: "#D97706", darkColor: "#FBBF24", bg: "#D97706", ink: "#FFFFFF" }
];

export const GRADIENT_ACCENTS = [
  { id: "grad-violet", label: "Violet → Blue", color: "#7657E8", darkColor: "#9176FF", bg: "linear-gradient(135deg, #7657E8, #438BFF)", ink: "#FFFFFF" },
  { id: "grad-sunset", label: "Sunset Coral", color: "#E11D48", darkColor: "#FF7E92", bg: "linear-gradient(135deg, #FF6B81, #F59E0B)", ink: "#FFFFFF" },
  { id: "grad-aurora", label: "Aurora Cyan", color: "#0284C7", darkColor: "#38BDF8", bg: "linear-gradient(135deg, #438BFF, #32C5D2)", ink: "#FFFFFF" },
  { id: "grad-obsidian", label: "Black → Indigo", color: "#1E1B4B", darkColor: "#A5B4FC", bg: "linear-gradient(135deg, #111827, #4338CA)", ink: "#FFFFFF" },
  { id: "grad-emerald", label: "Forest → Cyan", color: "#0F766E", darkColor: "#34D399", bg: "linear-gradient(135deg, #059669, #0891B2)", ink: "#FFFFFF" }
];

function hexLuminance(hex) {
  const h = String(hex || "").replace("#", "");
  if (h.length !== 6) return 0.2;
  const r = parseInt(h.slice(0, 2), 16) / 255;
  const g = parseInt(h.slice(2, 4), 16) / 255;
  const b = parseInt(h.slice(4, 6), 16) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function hexToSoft(hex, dark) {
  const h = String(hex || "").replace("#", "");
  if (h.length !== 6) return dark ? "rgba(145,118,255,0.16)" : "#EFEBFD";
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${dark ? 0.2 : 0.12})`;
}

let audioCtx = null;
let srTimer = null;
let speakingActive = false;
let listeningActive = false;
let activeRec = null;
let suppressFocusUntil = 0;

export function loadA11y() {
  try {
    const saved = JSON.parse(localStorage.getItem(A11Y_KEY));
    if (saved && typeof saved === "object") Object.assign(a11y, saved);
  } catch {}
  applyA11y();
}

export function saveA11y() {
  try { localStorage.setItem(A11Y_KEY, JSON.stringify(a11y)); } catch {}
}

export function isDarkEffective() {
  if (a11y.theme === "dark") return true;
  if (a11y.theme === "light") return false;
  return Boolean(window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches);
}

export function applyA11y() {
  const dark = isDarkEffective();
  document.body.classList.toggle("dark", dark);
  document.body.classList.toggle("big", Boolean(a11y.big));
  document.body.classList.toggle("hc", Boolean(a11y.highContrast));
  document.body.classList.toggle("reduce-motion", Boolean(a11y.reduceMotion));
  document.body.classList.toggle("wide-text", Boolean(a11y.wideText));

  // Text size (14px..24px, or +3px if legacy big toggle is checked)
  const basePx = Math.min(24, Math.max(14, Number(a11y.fontSize) || 17));
  const finalPx = a11y.big ? Math.min(24, Math.max(19, basePx)) : basePx;
  document.documentElement.style.setProperty("--fs", `${finalPx}px`);

  // Accent colour or gradient (yield to High-Contrast AAA when active)
  const root = document.documentElement.style;
  if (a11y.highContrast) {
    root.removeProperty("--primary");
    root.removeProperty("--primary-hover");
    root.removeProperty("--primary-bg");
    root.removeProperty("--primary-ink");
    root.removeProperty("--primary-soft");
  } else if (a11y.accentId === "custom") {
    const c = /^#[0-9a-fA-F]{6}$/.test(a11y.customColor) ? a11y.customColor : "#7657E8";
    const ink = hexLuminance(c) > 0.62 ? "#111111" : "#FFFFFF";
    root.setProperty("--primary", c);
    root.setProperty("--primary-hover", c);
    root.setProperty("--primary-bg", c);
    root.setProperty("--primary-ink", ink);
    root.setProperty("--primary-soft", hexToSoft(c, dark));
  } else {
    const all = [...SOLID_ACCENTS, ...GRADIENT_ACCENTS];
    const picked = all.find((p) => p.id === a11y.accentId) || SOLID_ACCENTS[0];
    const textAccent = dark && picked.darkColor ? picked.darkColor : picked.color;
    const bgFill = dark && picked.darkBg ? picked.darkBg : picked.bg;
    root.setProperty("--primary", textAccent);
    root.setProperty("--primary-hover", textAccent);
    root.setProperty("--primary-bg", bgFill);
    root.setProperty("--primary-ink", picked.ink || "#FFFFFF");
    root.setProperty("--primary-soft", hexToSoft(picked.color, dark));
  }

  document.querySelectorAll(".js-voice-toggle").forEach((btn) => {
    btn.setAttribute("aria-pressed", String(Boolean(a11y.voiceGuide)));
    btn.textContent = a11y.voiceGuide ? "Voice Guide: On" : "Voice Guide";
  });

  const themeLabel = a11y.theme === "system" ? "Theme: System" : a11y.theme === "dark" ? "Theme: Dark" : "Theme: Light";
  document.querySelectorAll(".js-theme-toggle").forEach((btn) => {
    btn.textContent = themeLabel;
  });
}

export function cycleTheme() {
  const order = ["light", "dark", "system"];
  a11y.theme = order[(order.indexOf(a11y.theme) + 1) % order.length];
  saveA11y();
  applyA11y();
  announceSR(`Theme changed to ${a11y.theme}.`);
}

export function setVoiceGuide(enabled, announce = true) {
  const next = Boolean(enabled);
  if (!next && a11y.voiceGuide && announce) speak("Voice Guide turned off.", { force: true, sr: true });
  a11y.voiceGuide = next;
  saveA11y();
  applyA11y();
  if (next && announce) {
    playTone("success");
    speak("Voice Guide turned on. Focused controls and alerts will be spoken aloud. Press Alt plus R to read any screen.", { force: true, sr: true });
  }
}

export function cleanSpeech(text) {
  return String(text || "")
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, " ")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

export function announceSR(text, assertive = false) {
  const clean = cleanSpeech(text);
  if (!clean) return;
  const region = document.getElementById(assertive ? "srAssertive" : "srPolite");
  if (!region) return;
  clearTimeout(srTimer);
  region.textContent = "";
  srTimer = setTimeout(() => { region.textContent = clean; }, 30);
}

function showVoiceStrip(msg) {
  const bar = document.getElementById("voiceStrip");
  const txt = document.getElementById("voiceStripText");
  if (bar && txt) { txt.textContent = msg; bar.hidden = false; }
}

function hideVoiceStrip() {
  const bar = document.getElementById("voiceStrip");
  if (bar) bar.hidden = true;
}

export function stopSpeaking() {
  if ("speechSynthesis" in window) {
    try { window.speechSynthesis.cancel(); } catch {}
  }
  speakingActive = false;
  if (!listeningActive) hideVoiceStrip();
}

export function speak(text, opts = {}) {
  const clean = cleanSpeech(text);
  if (!clean) return;
  if (opts.sr) announceSR(clean, Boolean(opts.assertive));
  if (!opts.force && !a11y.voiceGuide) return;
  if (!("speechSynthesis" in window) || typeof SpeechSynthesisUtterance !== "function") return;
  try {
    if (opts.interrupt !== false) window.speechSynthesis.cancel();
    const utt = new SpeechSynthesisUtterance(clean);
    utt.lang = "en-US";
    utt.rate = Math.min(2, Math.max(0.6, Number(a11y.speechRate) || 1));
    utt.onstart = () => {
      speakingActive = true;
      if (!listeningActive) showVoiceStrip("Speaking: " + (clean.length > 72 ? clean.slice(0, 69) + "..." : clean));
    };
    const done = () => { speakingActive = false; if (!listeningActive) hideVoiceStrip(); };
    utt.onend = done;
    utt.onerror = done;
    window.speechSynthesis.speak(utt);
  } catch {}
}

export function suppressFocusSpeech(ms = 450) {
  suppressFocusUntil = Date.now() + ms;
}

export function playTone(kind) {
  if (!a11y.audioCues && kind !== "chime") return;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!audioCtx) audioCtx = new AC();
    if (audioCtx.state === "suspended") audioCtx.resume().catch(() => {});

    const patterns = {
      success: [{ f: 523.25, d: 0.12, t: 0 }, { f: 659.25, d: 0.18, t: 0.09 }],
      complete: [{ f: 523.25, d: 0.1, t: 0 }, { f: 659.25, d: 0.1, t: 0.08 }, { f: 783.99, d: 0.2, t: 0.16 }],
      nav: [{ f: 440, d: 0.08, t: 0 }],
      error: [{ f: 220, d: 0.12, t: 0, type: "triangle" }, { f: 185, d: 0.18, t: 0.1, type: "triangle" }],
      delete: [{ f: 659.25, d: 0.1, t: 0 }, { f: 493.88, d: 0.15, t: 0.08 }],
      chime: [{ f: 523.25, d: 0.35, t: 0 }, { f: 659.25, d: 0.45, t: 0.15 }]
    };
    const notes = patterns[kind];
    if (!notes) return;
    const now = audioCtx.currentTime;
    for (const n of notes) {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = n.type || "sine";
      osc.frequency.setValueAtTime(n.f, now + n.t);
      gain.gain.setValueAtTime(0.0001, now + n.t);
      gain.gain.exponentialRampToValueAtTime(0.1, now + n.t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + n.t + n.d);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now + n.t);
      osc.stop(now + n.t + n.d + 0.03);
    }
  } catch {}
}

export function startVoiceRecognition(onTranscript, label = "Listening for voice input...") {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) {
    const msg = "Voice recognition requires Chrome or Edge. Voice Guide, Read Page, and keyboard navigation work in all browsers.";
    speak(msg, { force: true, sr: true });
    return { supported: false, message: msg };
  }
  if (listeningActive && activeRec) {
    try { activeRec.stop(); } catch {}
    return { supported: true, stopped: true };
  }
  stopSpeaking();
  const rec = new SR();
  rec.lang = "en-US";
  rec.interimResults = false;
  rec.maxAlternatives = 1;
  activeRec = rec;
  listeningActive = true;
  const micBtn = document.getElementById("btnVoiceCmd");
  if (micBtn) { micBtn.setAttribute("aria-pressed", "true"); micBtn.textContent = "Listening..."; }
  showVoiceStrip(label);
  playTone("success");

  const cleanup = () => {
    listeningActive = false;
    activeRec = null;
    if (micBtn) { micBtn.setAttribute("aria-pressed", "false"); micBtn.textContent = "Voice Cmd"; }
    if (!speakingActive) hideVoiceStrip();
  };

  rec.onresult = (e) => {
    const transcript = e.results?.[0]?.[0]?.transcript?.trim() || "";
    cleanup();
    if (transcript) onTranscript(transcript);
  };
  rec.onerror = () => { cleanup(); playTone("error"); };
  rec.onend = cleanup;
  rec.start();
  return { supported: true };
}

export function initFocusSpeech() {
  document.addEventListener("focusin", (e) => {
    if (!a11y.voiceGuide || Date.now() < suppressFocusUntil) return;
    const t = e.target;
    if (!t || t === document.body) return;
    const label = t.getAttribute?.("aria-label") || t.textContent?.trim() || t.getAttribute?.("placeholder") || "";
    if (label) speak(label.slice(0, 120), { interrupt: true });
  });

  if (window.matchMedia) {
    window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
      if (a11y.theme === "system") applyA11y();
    });
  }
}
