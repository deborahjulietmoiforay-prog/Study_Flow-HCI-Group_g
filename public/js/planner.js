// StudyFlow Smart Study Planner (Daily, Weekly, Monthly + Recurring Study Sessions)

import { api } from "./api.js";
import { store, notify } from "./state.js";
import { playTone } from "./a11y.js";
import { openModuleModal } from "./modules.js";
import { closeModal, confirmAction, esc, formatDateShort, openModal, toast, todayStr } from "./ui.js";

let viewMode = "weekly"; // "daily" | "weekly" | "monthly" | "list"
let listTab = "upcoming"; // "upcoming" | "missed" | "completed"
let moduleFilter = "all";
let anchorDate = todayStr();

function shiftDate(dateStr, deltaDays) {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + deltaDays);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
}

function getWeekDates(baseStr) {
  const [y, m, d] = baseStr.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  const day = dt.getDay(); // 0=Sun
  const diffToMon = day === 0 ? -6 : 1 - day;
  dt.setDate(dt.getDate() + diffToMon);
  const out = [];
  for (let i = 0; i < 7; i++) {
    out.push(`${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`);
    dt.setDate(dt.getDate() + 1);
  }
  return out;
}

function getMonthGrid(baseStr) {
  const [y, m] = baseStr.split("-").map(Number);
  const first = new Date(y, m - 1, 1);
  const startOffset = first.getDay() === 0 ? 6 : first.getDay() - 1;
  const start = new Date(y, m - 1, 1 - startOffset);
  const cells = [];
  for (let i = 0; i < 42; i++) {
    const dt = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    const iso = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
    cells.push({ iso, dayNum: dt.getDate(), inMonth: dt.getMonth() === m - 1 });
  }
  return cells;
}

export function openSessionModal(existing = null, onSaved = null) {
  const isEdit = Boolean(existing);
  const modOpts = `<option value="">General study</option>` + store.modules.map((m) =>
    `<option value="${esc(m.id)}" ${existing?.module_id === m.id ? "selected" : ""}>${esc(m.code)} — ${esc(m.name)}</option>`
  ).join("");

  openModal(isEdit ? "Edit / reschedule study session" : "Schedule a study session", `
    <form id="sessForm" novalidate>
      <div class="field">
        <label for="ssMod">Module</label>
        <div style="display:flex;gap:8px;align-items:center;">
          <select id="ssMod" style="flex:1;">${modOpts}</select>
          <button type="button" id="ssQuickMod" class="btn sm">+ New</button>
        </div>
      </div>
      <div class="field">
        <label for="ssTopic">Topic you intend to study</label>
        <input id="ssTopic" type="text" maxlength="140" placeholder="e.g. Revise Binary Search Trees & practice 3 problems" value="${esc(existing?.topic || "")}" required>
      </div>
      <div class="form-row">
        <div class="field">
          <label for="ssDate">Study date</label>
          <input id="ssDate" type="date" value="${esc(existing?.session_date || anchorDate || todayStr())}" required>
        </div>
        <div class="field">
          <label for="ssTime">Start time</label>
          <input id="ssTime" type="time" value="${esc(existing?.start_time || "18:00")}" required>
        </div>
      </div>
      <div class="form-row">
        <div class="field">
          <label for="ssDur">Intended duration</label>
          <select id="ssDur">
            ${[15, 30, 45, 60, 90, 120].map((m) =>
              `<option value="${m}" ${(existing?.duration_mins || 45) === m ? "selected" : ""}>${m} minutes</option>`
            ).join("")}
          </select>
        </div>
        <div class="field">
          <label for="ssRem">Reminder before session</label>
          <select id="ssRem">
            <option value="0" ${existing?.reminder_mins === 0 ? "selected" : ""}>At start time</option>
            <option value="5" ${existing?.reminder_mins === 5 ? "selected" : ""}>5 minutes before</option>
            <option value="15" ${(existing?.reminder_mins ?? 15) === 15 ? "selected" : ""}>15 minutes before</option>
            <option value="30" ${existing?.reminder_mins === 30 ? "selected" : ""}>30 minutes before</option>
            <option value="60" ${existing?.reminder_mins === 60 ? "selected" : ""}>1 hour before</option>
          </select>
        </div>
      </div>
      <div class="form-row">
        <div class="field">
          <label for="ssRec">Repeat session</label>
          <select id="ssRec">
            <option value="none" ${(existing?.recurrence || "none") === "none" ? "selected" : ""}>Does not repeat</option>
            <option value="daily" ${existing?.recurrence === "daily" ? "selected" : ""}>Daily (next 5 days)</option>
            <option value="weekly" ${existing?.recurrence === "weekly" ? "selected" : ""}>Weekly (next 4 weeks)</option>
          </select>
        </div>
        ${isEdit ? `
          <div class="field">
            <label for="ssStatus">Session status</label>
            <select id="ssStatus">
              <option value="scheduled" ${existing.status === "scheduled" ? "selected" : ""}>Scheduled</option>
              <option value="completed" ${existing.status === "completed" ? "selected" : ""}>Completed</option>
              <option value="missed" ${existing.status === "missed" ? "selected" : ""}>Missed</option>
              <option value="cancelled" ${existing.status === "cancelled" ? "selected" : ""}>Cancelled</option>
            </select>
          </div>
        ` : ""}
      </div>
      <div id="ssErr" class="err-msg" role="alert"></div>
      <div class="form-actions" style="justify-content:flex-end;">
        <button type="button" class="btn" id="ssCancel">Cancel</button>
        <button type="submit" class="btn primary">${isEdit ? "Save changes" : "Save study session"}</button>
      </div>
    </form>
  `, (body) => {
    body.querySelector("#ssCancel").addEventListener("click", closeModal);
    body.querySelector("#ssQuickMod").addEventListener("click", () => {
      closeModal();
      openModuleModal(null, () => openSessionModal(existing, onSaved));
    });
    body.querySelector("#sessForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const errEl = body.querySelector("#ssErr");
      errEl.textContent = "";
      const payload = {
        moduleId: body.querySelector("#ssMod").value || null,
        topic: body.querySelector("#ssTopic").value.trim(),
        sessionDate: body.querySelector("#ssDate").value,
        startTime: body.querySelector("#ssTime").value,
        durationMins: Number(body.querySelector("#ssDur").value) || 45,
        reminderMins: Number(body.querySelector("#ssRem").value) || 0,
        recurrence: body.querySelector("#ssRec").value,
        status: isEdit ? body.querySelector("#ssStatus").value : "scheduled"
      };
      try {
        if (isEdit) {
          const res = await api(`/api/sessions/${existing.id}`, { method: "PATCH", body: payload });
          if (res.session) {
            const idx = store.sessions.findIndex((s) => s.id === existing.id);
            if (idx !== -1) store.sessions[idx] = res.session;
          }
          toast("Study session updated.");
        } else {
          const res = await api("/api/sessions", { method: "POST", body: payload });
          if (Array.isArray(res.sessions)) store.sessions.push(...res.sessions);
          toast(res.count > 1 ? `Scheduled ${res.count} recurring study sessions.` : "Study session scheduled.");
        }
        playTone("success");
        closeModal();
        notify("sessions");
        onSaved?.();
      } catch (err) {
        errEl.textContent = err.message;
        playTone("error");
      }
    });
  });
}

export function renderPlanner(navigate, opts = {}) {
  const el = document.getElementById("view-planner");
  if (!el) return;

  const today = todayStr();
  const filteredSessions = store.sessions.filter((s) => moduleFilter === "all" || s.module_id === moduleFilter);
  const filteredTasks = store.tasks.filter((t) => moduleFilter === "all" || t.module_id === moduleFilter);

  const renderEventsForDate = (iso) => {
    const daySess = filteredSessions.filter((s) => s.session_date === iso && s.status !== "cancelled");
    const dayDue = filteredTasks.filter((t) => t.due_date === iso && t.status !== "completed");
    return `
      ${daySess.map((s) => `
        <button type="button" class="cal-event session js-edit-sess" data-id="${esc(s.id)}" title="Study Session: ${esc(s.topic)} (${s.start_time}, ${s.duration_mins}m)">
          📖 ${esc(s.start_time)} ${esc(s.topic)}
        </button>
      `).join("")}
      ${dayDue.map((t) => `
        <button type="button" class="cal-event deadline js-jump-tasks" title="Academic Deadline: ${esc(t.title)}">
          ⏰ Due: ${esc(t.title)}
        </button>
      `).join("")}
    `;
  };

  let bodyHtml = "";
  if (viewMode === "daily") {
    const daySess = filteredSessions.filter((s) => s.session_date === anchorDate);
    const dayDue = filteredTasks.filter((t) => t.due_date === anchorDate);
    bodyHtml = `
      <div class="card">
        <div class="card-header">
          <h3 class="card-title">Daily Timetable — ${formatDateShort(anchorDate)} ${anchorDate === today ? "(Today)" : ""}</h3>
          <div style="display:flex;gap:6px;">
            <button type="button" class="btn sm" id="calPrev">← Prev day</button>
            <button type="button" class="btn sm" id="calToday">Today</button>
            <button type="button" class="btn sm" id="calNext">Next day →</button>
          </div>
        </div>
        <h4 style="margin-bottom:8px;color:var(--primary);">📖 Planned Study Sessions (${daySess.length})</h4>
        ${daySess.length ? `<ul class="item-list">${daySess.map((s) => sessionRowHtml(s)).join("")}</ul>` : `<p class="muted small">No study sessions planned for this day.</p>`}
        <h4 style="margin:18px 0 8px;color:var(--bad);">⏰ Academic Deadlines on this Day (${dayDue.length})</h4>
        ${dayDue.length ? `<ul class="item-list">${dayDue.map((t) => `
          <li class="item-row"><div class="item-body"><div class="item-title">${esc(t.title)}</div><div class="item-meta"><span class="badge bad">Deadline · ${esc(t.due_time)}</span><span class="badge neutral">${esc(t.module_code || "General")}</span></div></div></li>
        `).join("")}</ul>` : `<p class="muted small">No deadlines due on this day.</p>`}
      </div>
    `;
  } else if (viewMode === "weekly") {
    const days = getWeekDates(anchorDate);
    const labels = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
    bodyHtml = `
      <div class="card">
        <div class="card-header">
          <h3 class="card-title">Weekly Timetable (${formatDateShort(days[0])} – ${formatDateShort(days[6])})</h3>
          <div style="display:flex;gap:6px;">
            <button type="button" class="btn sm" id="calPrev">← Prev week</button>
            <button type="button" class="btn sm" id="calToday">This week</button>
            <button type="button" class="btn sm" id="calNext">Next week →</button>
          </div>
        </div>
        <div class="calendar-grid">
          ${labels.map((l) => `<div class="cal-head">${l}</div>`).join("")}
          ${days.map((iso, i) => `
            <div class="cal-cell ${iso === today ? "today" : ""}">
              <div class="cal-day-num">${labels[i]} ${formatDateShort(iso)}</div>
              ${renderEventsForDate(iso)}
            </div>
          `).join("")}
        </div>
      </div>
    `;
  } else if (viewMode === "monthly") {
    const cells = getMonthGrid(anchorDate);
    const [y, m] = anchorDate.split("-").map(Number);
    const monthTitle = new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: "long", year: "numeric" });
    bodyHtml = `
      <div class="card">
        <div class="card-header">
          <h3 class="card-title">Monthly Calendar — ${monthTitle}</h3>
          <div style="display:flex;gap:6px;">
            <button type="button" class="btn sm" id="calPrev">← Prev month</button>
            <button type="button" class="btn sm" id="calToday">This month</button>
            <button type="button" class="btn sm" id="calNext">Next month →</button>
          </div>
        </div>
        <div class="calendar-grid">
          ${["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((l) => `<div class="cal-head">${l}</div>`).join("")}
          ${cells.map((c) => `
            <div class="cal-cell ${c.iso === today ? "today" : ""} ${c.inMonth ? "" : "other-month"}">
              <div class="cal-day-num">${c.dayNum}</div>
              ${renderEventsForDate(c.iso)}
            </div>
          `).join("")}
        </div>
      </div>
    `;
  } else {
    const list = filteredSessions.filter((s) => {
      if (listTab === "upcoming") return s.status === "scheduled";
      if (listTab === "missed") return s.status === "missed";
      return s.status === "completed";
    });
    bodyHtml = `
      <div class="card">
        <div class="subtabs" role="tablist" aria-label="Session status filter">
          <button type="button" class="subtab js-ltab ${listTab === "upcoming" ? "active" : ""}" data-lt="upcoming">Upcoming (${filteredSessions.filter((s) => s.status === "scheduled").length})</button>
          <button type="button" class="subtab js-ltab ${listTab === "missed" ? "active" : ""}" data-lt="missed">Missed (${filteredSessions.filter((s) => s.status === "missed").length})</button>
          <button type="button" class="subtab js-ltab ${listTab === "completed" ? "active" : ""}" data-lt="completed">Completed (${filteredSessions.filter((s) => s.status === "completed").length})</button>
        </div>
        ${list.length ? `<ul class="item-list">${list.map((s) => sessionRowHtml(s)).join("")}</ul>` : `<div class="empty-state"><p>No ${listTab} study sessions found.</p></div>`}
      </div>
    `;
  }

  el.innerHTML = `
    <div class="page-header">
      <div>
        <h2 id="h-planner" tabindex="-1">Smart Study Planner</h2>
        <p class="muted small">Plan dedicated study periods separately from assignment deadlines. <span class="badge primary">📖 Study Session</span> vs <span class="badge bad">⏰ Academic Deadline</span></p>
      </div>
      <div class="page-header-actions">
        <button type="button" id="btnNewSession" class="btn primary">+ Schedule study session</button>
      </div>
    </div>

    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;margin-bottom:14px;">
      <div class="subtabs" role="tablist" aria-label="Planner view">
        ${[["daily", "Daily"], ["weekly", "Weekly"], ["monthly", "Monthly"], ["list", "Sessions List"]].map(([k, lbl]) => `
          <button type="button" class="subtab js-pmode ${viewMode === k ? "active" : ""}" data-pm="${k}">${lbl}</button>
        `).join("")}
      </div>
      <div class="field" style="margin:0;min-width:200px;max-width:260px;">
        <label for="plModFilter" class="sr">Filter calendar by module</label>
        <select id="plModFilter">
          <option value="all">All modules</option>
          ${store.modules.map((m) => `<option value="${esc(m.id)}" ${moduleFilter === m.id ? "selected" : ""}>${esc(m.code)} — ${esc(m.name)}</option>`).join("")}
        </select>
      </div>
    </div>

    ${bodyHtml}
  `;

  document.getElementById("btnNewSession")?.addEventListener("click", () => openSessionModal(null, () => renderPlanner(navigate)));
  el.querySelectorAll(".js-pmode").forEach((b) => b.addEventListener("click", () => { viewMode = b.dataset.pm; renderPlanner(navigate); }));
  el.querySelectorAll(".js-ltab").forEach((b) => b.addEventListener("click", () => { listTab = b.dataset.lt; renderPlanner(navigate); }));
  document.getElementById("plModFilter")?.addEventListener("change", (e) => { moduleFilter = e.target.value; renderPlanner(navigate); });

  document.getElementById("calPrev")?.addEventListener("click", () => {
    anchorDate = shiftDate(anchorDate, viewMode === "daily" ? -1 : viewMode === "weekly" ? -7 : -30);
    renderPlanner(navigate);
  });
  document.getElementById("calNext")?.addEventListener("click", () => {
    anchorDate = shiftDate(anchorDate, viewMode === "daily" ? 1 : viewMode === "weekly" ? 7 : 30);
    renderPlanner(navigate);
  });
  document.getElementById("calToday")?.addEventListener("click", () => { anchorDate = todayStr(); renderPlanner(navigate); });

  el.querySelectorAll(".js-edit-sess").forEach((btn) => {
    btn.addEventListener("click", () => {
      const s = store.sessions.find((x) => x.id === btn.dataset.id);
      if (s) openSessionModal(s, () => renderPlanner(navigate));
    });
  });

  el.querySelectorAll(".js-jump-tasks").forEach((btn) => {
    btn.addEventListener("click", () => navigate("tasks"));
  });

  el.querySelectorAll(".js-complete-sess").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const s = store.sessions.find((x) => x.id === btn.dataset.id);
      if (!s) return;
      const res = await api(`/api/sessions/${s.id}`, { method: "PATCH", body: { status: "completed" } });
      if (res.session) Object.assign(s, res.session);
      playTone("complete");
      toast(`Study session marked completed: ${s.topic}`);
      notify("sessions");
      renderPlanner(navigate);
    });
  });

  el.querySelectorAll(".js-focus-sess").forEach((btn) => {
    btn.addEventListener("click", () => {
      const s = store.sessions.find((x) => x.id === btn.dataset.id);
      navigate("focus", { presetSession: s });
    });
  });

  el.querySelectorAll(".js-del-sess").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const s = store.sessions.find((x) => x.id === btn.dataset.id);
      if (!s) return;
      const ok = await confirmAction("Cancel & delete study session?", `Remove "${s.topic}" (${s.session_date} ${s.start_time})?`, "Delete");
      if (!ok) return;
      await api(`/api/sessions/${s.id}`, { method: "DELETE" });
      store.sessions = store.sessions.filter((x) => x.id !== s.id);
      playTone("delete");
      toast("Study session removed.");
      notify("sessions");
      renderPlanner(navigate);
    });
  });

  if (opts.openNew) openSessionModal(null, () => renderPlanner(navigate));
}

function sessionRowHtml(s) {
  const statusTone = s.status === "completed" ? "good" : s.status === "missed" ? "bad" : "primary";
  return `
    <li class="item-row">
      <span class="module-dot" style="background:${esc(s.module_color || "#7657E8")};margin-top:6px;"></span>
      <div class="item-body">
        <div class="item-title">${esc(s.topic)}</div>
        <div class="item-meta">
          <span class="badge neutral">${esc(s.module_code || "General")}</span>
          <span>${formatDateShort(s.session_date)} at ${esc(s.start_time)}</span>
          <span>${s.duration_mins} min</span>
          <span>Reminder: ${s.reminder_mins}m before</span>
          ${s.recurrence !== "none" ? `<span class="badge cyan">Repeats ${esc(s.recurrence)}</span>` : ""}
          <span class="badge ${statusTone}">${esc(s.status)}</span>
        </div>
      </div>
      <div class="item-actions">
        ${s.status === "scheduled" ? `<button type="button" class="btn sm soft js-focus-sess" data-id="${esc(s.id)}">Focus</button>` : ""}
        ${s.status !== "completed" ? `<button type="button" class="btn sm js-complete-sess" data-id="${esc(s.id)}">Done</button>` : ""}
        <button type="button" class="btn sm js-edit-sess" data-id="${esc(s.id)}">Reschedule</button>
        <button type="button" class="btn sm danger js-del-sess" data-id="${esc(s.id)}">Delete</button>
      </div>
    </li>
  `;
}
