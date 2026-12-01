// StudyFlow Focus Room (Presets, Custom, Breaks, Web Audio Ambience, Completion Check-in)

import { api } from "./api.js";
import { store, notify } from "./state.js";
import { announceSR, playTone, speak } from "./a11y.js";
import { closeModal, esc, openModal, toast, todayStr } from "./ui.js";

let mode = "focus"; // "focus" | "short" | "long"
let selectedMins = 25;
let totalSec = 25 * 60;
let leftSec = totalSec;
let running = false;
let endTime = 0;
let tickHandle = null;
let soundEnabled = true;
let ambienceKind = "off"; // "off" | "rain" | "brown" | "drone"
let selectedModuleId = "";
let focusTopic = "";

// Web Audio Ambience Generator (works 100% offline)
let ambCtx = null;
let ambNode = null;
let ambGain = null;

function stopAmbience() {
  try {
    if (ambNode) { ambNode.stop?.(); ambNode.disconnect?.(); ambNode = null; }
    if (ambGain) { ambGain.disconnect?.(); ambGain = null; }
  } catch {}
}

function startAmbience(kind) {
  stopAmbience();
  if (kind === "off") return;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!ambCtx) ambCtx = new AC();
    if (ambCtx.state === "suspended") ambCtx.resume().catch(() => {});

    ambGain = ambCtx.createGain();
    ambGain.gain.value = 0.04;
    ambGain.connect(ambCtx.destination);

    if (kind === "drone") {
      const osc = ambCtx.createOscillator();
      osc.type = "sine";
      osc.frequency.value = 174; // gentle warm low tone
      osc.connect(ambGain);
      osc.start();
      ambNode = osc;
    } else {
      const bufferSize = ambCtx.sampleRate * 2;
      const buf = ambCtx.createBuffer(1, bufferSize, ambCtx.sampleRate);
      const data = buf.getChannelData(0);
      let lastOut = 0;
      for (let i = 0; i < bufferSize; i++) {
        const white = Math.random() * 2 - 1;
        if (kind === "brown") {
          data[i] = (lastOut + 0.02 * white) / 1.02;
          lastOut = data[i];
          data[i] *= 2.5;
        } else {
          data[i] = (lastOut * 0.85 + white * 0.15);
          lastOut = data[i];
        }
      }
      const src = ambCtx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.connect(ambGain);
      src.start();
      ambNode = src;
    }
  } catch {}
}

function formatClock(sec) {
  const m = String(Math.floor(sec / 60)).padStart(2, "0");
  const s = String(sec % 60).padStart(2, "0");
  return `${m}:${s}`;
}

function updateClockDom() {
  const clockEl = document.getElementById("frClock");
  const ringEl = document.getElementById("frRingFg");
  const statusEl = document.getElementById("frStatus");
  if (clockEl) clockEl.textContent = formatClock(leftSec);
  if (ringEl) {
    const circumference = 2 * Math.PI * 108;
    const progress = totalSec > 0 ? (totalSec - leftSec) / totalSec : 0;
    ringEl.style.strokeDasharray = String(circumference);
    ringEl.style.strokeDashoffset = String(circumference * (1 - progress));
  }
  if (statusEl) {
    const lbl = mode === "focus" ? (focusTopic ? `Focusing: ${focusTopic}` : "Focus session") : mode === "short" ? "Short break" : "Long break";
    statusEl.textContent = running ? `${lbl} in progress` : leftSec < totalSec ? `${lbl} paused` : `Ready — ${lbl}`;
  }
  document.title = running ? `${formatClock(leftSec)} · Focus Room — StudyFlow` : "StudyFlow — Plan smarter. Study better. Achieve more.";
}

function setTimerConfig(nextMode, mins) {
  running = false;
  clearInterval(tickHandle);
  stopAmbience();
  mode = nextMode;
  selectedMins = Math.max(1, Math.min(180, Number(mins) || 25));
  totalSec = selectedMins * 60;
  leftSec = totalSec;
  updateClockDom();
  const startBtn = document.getElementById("frStartBtn");
  if (startBtn) startBtn.textContent = "Start";
}

async function handlePeriodComplete() {
  running = false;
  clearInterval(tickHandle);
  stopAmbience();
  if (soundEnabled) playTone("chime");
  if (navigator.vibrate) try { navigator.vibrate([200, 100, 200]); } catch {}

  const completedMins = selectedMins;
  const completedMode = mode;

  if (completedMode === "focus") {
    speak("Focus session complete! Great work. Please confirm if you finished your study activity.", { force: true, sr: true });
    openModal("Focus session complete!", `
      <p>You completed <strong>${completedMins} minutes</strong> of focused study${focusTopic ? ` on <strong>${esc(focusTopic)}</strong>` : ""}.</p>
      <p class="muted small" style="margin-top:6px;">Did you complete your intended study activity?</p>
      <div class="form-actions" style="margin-top:16px;">
        <button type="button" id="fcYes" class="btn primary">Yes, completed!</button>
        <button type="button" id="fcPartial" class="btn">Made progress (partially)</button>
      </div>
    `, (body) => {
      const logIt = async (doneAct) => {
        try {
          const res = await api("/api/focus", {
            method: "POST",
            body: {
              mode: "focus",
              durationMins: completedMins,
              moduleId: selectedModuleId || null,
              topic: focusTopic,
              completedActivity: doneAct
            }
          });
          if (res.log) store.focusLogs.unshift(res.log);
          closeModal();
          notify("focus");
          setTimerConfig("short", 5);
          renderFocusRoom();
          toast(`Logged ${completedMins}m focus session! Ready for a 5-minute break.`);
        } catch (err) { toast(err.message); }
      };
      body.querySelector("#fcYes").addEventListener("click", () => logIt(true));
      body.querySelector("#fcPartial").addEventListener("click", () => logIt(false));
    });
  } else {
    try {
      const res = await api("/api/focus", {
        method: "POST",
        body: { mode: completedMode, durationMins: completedMins, completedActivity: true }
      });
      if (res.log) store.focusLogs.unshift(res.log);
      notify("focus");
    } catch {}
    setTimerConfig("focus", 25);
    renderFocusRoom();
    toast("Break complete! Ready for your next focus session.");
    speak("Break complete. Ready to focus again.", { force: true, sr: true });
  }
}

function tick() {
  if (!running) return;
  const rem = Math.max(0, Math.ceil((endTime - Date.now()) / 1000));
  if (rem !== leftSec) {
    const prev = leftSec;
    leftSec = rem;
    updateClockDom();
    for (const m of [600, 300, 60]) {
      if (prev > m && rem <= m && rem > 0) {
        const msg = `${m / 60} minute${m === 60 ? "" : "s"} remaining.`;
        announceSR(msg);
        speak(msg);
      }
    }
  }
  if (rem <= 0) handlePeriodComplete();
}

export function renderFocusRoom(opts = {}) {
  const el = document.getElementById("view-focus");
  if (!el) return;

  if (opts.presetSession) {
    selectedModuleId = opts.presetSession.module_id || "";
    focusTopic = opts.presetSession.topic || "";
    setTimerConfig("focus", opts.presetSession.duration_mins || 25);
  }

  const today = todayStr();
  const weekCutoff = new Date(Date.now() - 7 * 86400000).toISOString();
  const focusAll = store.focusLogs.filter((f) => f.mode === "focus");
  const focusToday = focusAll.filter((f) => f.completed_at?.slice(0, 10) === today);
  const focusWeek = focusAll.filter((f) => f.completed_at >= weekCutoff);
  const breaksCount = store.focusLogs.filter((f) => f.mode !== "focus").length;

  const totalFocusMins = focusAll.reduce((a, b) => a + (b.duration_mins || 0), 0);
  const todayMins = focusToday.reduce((a, b) => a + (b.duration_mins || 0), 0);
  const weekMins = focusWeek.reduce((a, b) => a + (b.duration_mins || 0), 0);
  const dailyGoal = store.user?.dailyFocusGoal || 60;

  el.innerHTML = `
    <div class="page-header">
      <div>
        <h2 id="h-focus" tabindex="-1">Focus Room</h2>
        <p class="muted small">Eliminate distractions, study in timed blocks, and log completed learning sessions.</p>
      </div>
    </div>

    <div class="grid-4" style="margin-bottom:18px;">
      <div class="stat-card static tone-primary"><span class="stat-value">${todayMins}m</span><span class="stat-label">Today (goal ${dailyGoal}m)</span></div>
      <div class="stat-card static tone-secondary"><span class="stat-value">${focusToday.length}</span><span class="stat-label">Sessions today</span></div>
      <div class="stat-card static tone-cyan"><span class="stat-value">${weekMins}m</span><span class="stat-label">This week</span></div>
      <div class="stat-card static tone-good"><span class="stat-value">${totalFocusMins}m</span><span class="stat-label">Total focus · ${breaksCount} breaks</span></div>
    </div>

    <div class="grid-main-side">
      <div class="card focus-stage">
        <div style="display:flex;justify-content:center;gap:6px;flex-wrap:wrap;margin-bottom:12px;" role="group" aria-label="Focus presets">
          ${[15, 25, 30, 45, 60].map((m) => `
            <button type="button" class="chip js-fr-preset ${mode === "focus" && selectedMins === m ? "active" : ""}" data-mode="focus" data-mins="${m}">${m} min</button>
          `).join("")}
          <button type="button" class="chip js-fr-preset ${mode === "short" ? "active" : ""}" data-mode="short" data-mins="5">5m Break</button>
          <button type="button" class="chip js-fr-preset ${mode === "long" ? "active" : ""}" data-mode="long" data-mins="15">15m Long Break</button>
        </div>

        <p id="frStatus" class="text-primary" style="font-weight:700;" aria-live="polite">Ready to focus</p>

        <div class="timer-ring-wrap">
          <svg class="timer-ring-svg" viewBox="0 0 240 240" aria-hidden="true">
            <circle class="timer-ring-bg" cx="120" cy="120" r="108"></circle>
            <circle id="frRingFg" class="timer-ring-fg" cx="120" cy="120" r="108"></circle>
          </svg>
          <div id="frClock" class="timer-clock" role="timer" aria-live="off">${formatClock(leftSec)}</div>
        </div>

        <div class="form-actions" style="justify-content:center;margin-top:12px;">
          <button type="button" id="frStartBtn" class="btn primary" style="min-width:120px;">${running ? "Pause" : leftSec < totalSec ? "Resume" : "Start"}</button>
          <button type="button" id="frResetBtn" class="btn">Reset</button>
          <button type="button" id="frSoundBtn" class="btn" aria-pressed="${soundEnabled}">${soundEnabled ? "Chime: On" : "Chime: Off"}</button>
        </div>
        <p class="muted small" style="margin-top:12px;">Reset or incomplete timers are never counted as completed sessions.</p>
      </div>

      <div class="card">
        <h3 class="card-title" style="margin-bottom:12px;">Session Settings &amp; Ambience</h3>
        <div class="field">
          <label for="frModSelect">Module you are studying</label>
          <select id="frModSelect">
            <option value="">General study</option>
            ${store.modules.map((m) => `<option value="${esc(m.id)}" ${selectedModuleId === m.id ? "selected" : ""}>${esc(m.code)} — ${esc(m.name)}</option>`).join("")}
          </select>
        </div>
        <div class="field">
          <label for="frTopicInput">Topic / study goal for this session</label>
          <input id="frTopicInput" type="text" maxlength="120" placeholder="e.g. Chapter 4 exercises" value="${esc(focusTopic)}">
        </div>
        <div class="form-row">
          <div class="field">
            <label for="frCustomMins">Custom focus minutes</label>
            <div style="display:flex;gap:8px;">
              <input id="frCustomMins" type="number" min="1" max="180" value="${selectedMins}">
              <button type="button" id="frApplyCustom" class="btn sm">Set</button>
            </div>
          </div>
          <div class="field">
            <label for="frAmbience">Background ambience</label>
            <select id="frAmbience">
              <option value="off" ${ambienceKind === "off" ? "selected" : ""}>Off (Silent)</option>
              <option value="rain" ${ambienceKind === "rain" ? "selected" : ""}>Soft Rain</option>
              <option value="brown" ${ambienceKind === "brown" ? "selected" : ""}>Warm Study Hum</option>
              <option value="drone" ${ambienceKind === "drone" ? "selected" : ""}>Gentle Focus Drone</option>
            </select>
          </div>
        </div>
      </div>
    </div>
  `;

  updateClockDom();

  el.querySelectorAll(".js-fr-preset").forEach((btn) => {
    btn.addEventListener("click", () => {
      setTimerConfig(btn.dataset.mode, Number(btn.dataset.mins));
      renderFocusRoom();
      playTone("nav");
    });
  });

  document.getElementById("frApplyCustom")?.addEventListener("click", () => {
    const val = Number(document.getElementById("frCustomMins").value) || 25;
    setTimerConfig("focus", val);
    renderFocusRoom();
    toast(`Custom focus timer set to ${val} minutes.`);
  });

  document.getElementById("frModSelect")?.addEventListener("change", (e) => { selectedModuleId = e.target.value; });
  document.getElementById("frTopicInput")?.addEventListener("input", (e) => { focusTopic = e.target.value.trim(); updateClockDom(); });
  document.getElementById("frAmbience")?.addEventListener("change", (e) => {
    ambienceKind = e.target.value;
    if (running) startAmbience(ambienceKind);
    else stopAmbience();
  });

  document.getElementById("frStartBtn")?.addEventListener("click", () => {
    if (running) {
      leftSec = Math.max(0, Math.ceil((endTime - Date.now()) / 1000));
      running = false;
      clearInterval(tickHandle);
      stopAmbience();
      document.getElementById("frStartBtn").textContent = "Resume";
      updateClockDom();
      playTone("nav");
      speak("Timer paused.");
      return;
    }
    running = true;
    endTime = Date.now() + leftSec * 1000;
    document.getElementById("frStartBtn").textContent = "Pause";
    startAmbience(ambienceKind);
    updateClockDom();
    clearInterval(tickHandle);
    tickHandle = setInterval(tick, 250);
    playTone("success");
    speak("Focus timer started.");
  });

  document.getElementById("frResetBtn")?.addEventListener("click", () => {
    setTimerConfig(mode, selectedMins);
    playTone("nav");
    toast("Timer reset (not counted as a completed session).");
  });

  document.getElementById("frSoundBtn")?.addEventListener("click", () => {
    soundEnabled = !soundEnabled;
    renderFocusRoom();
    toast(soundEnabled ? "Completion chime on." : "Completion chime muted.");
  });
}
