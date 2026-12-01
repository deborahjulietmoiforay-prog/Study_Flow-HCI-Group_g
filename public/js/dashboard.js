// StudyFlow Student Dashboard

import { store } from "./state.js";
import { esc, daysUntil, deadlineCountdown, formatDateShort, todayStr } from "./ui.js";

export function renderDashboard(navigate) {
  const el = document.getElementById("view-dashboard");
  if (!el || !store.user) return;

  const first = store.user.fullName.split(/\s+/)[0] || "Student";
  const h = new Date().getHours();
  const greet = h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
  const today = todayStr();

  const pendingTasks = store.tasks.filter((t) => t.status !== "completed");
  const completedTasks = store.tasks.filter((t) => t.status === "completed");
  const overdueTasks = pendingTasks.filter((t) => daysUntil(t.due_date) < 0);
  const dueWeek = pendingTasks.filter((t) => { const d = daysUntil(t.due_date); return d >= 0 && d <= 7; });

  const upcomingSessions = store.sessions.filter((s) => s.status === "scheduled" && s.session_date >= today);
  const todaySessions = upcomingSessions.filter((s) => s.session_date === today);
  const missedSessions = store.sessions.filter((s) => s.status === "missed");

  const todayFocusMins = store.focusLogs
    .filter((f) => f.mode === "focus" && f.completed_at?.slice(0, 10) === today)
    .reduce((a, b) => a + (b.duration_mins || 0), 0);
  const focusGoal = store.user.dailyFocusGoal || 60;
  const focusPct = Math.min(100, Math.round((todayFocusMins / focusGoal) * 100));

  const taskPct = store.tasks.length ? Math.round((completedTasks.length / store.tasks.length) * 100) : 0;

  el.innerHTML = `
    <div class="page-header">
      <div>
        <h2 id="h-dashboard" tabindex="-1">${greet}, ${esc(first)}</h2>
        <p class="muted small">${new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric", year: "numeric" })} · ${esc(store.user.university || "University")}${store.user.programme ? " · " + esc(store.user.programme) : ""}</p>
      </div>
      <div class="page-header-actions">
        <button type="button" class="btn primary" id="dashPlanBtn">+ Schedule study</button>
        <button type="button" class="btn" id="dashTaskBtn">+ Add deadline</button>
        <button type="button" class="btn soft" id="dashFocusBtn">Start Focus Room</button>
      </div>
    </div>

    ${!store.user.emailVerified ? `
      <div class="info-banner warn" role="status">
        <strong>Email not yet verified.</strong> Open <button type="button" class="link-btn" id="dashVerifyLink" style="padding:0 4px;">Settings</button> to verify your email address.
      </div>
    ` : ""}

    <div class="grid-4" style="margin-bottom:18px;">
      <button type="button" class="stat-card tone-primary" data-dash-nav="planner">
        <span class="stat-value">${upcomingSessions.length}</span>
        <span class="stat-label">Planned study sessions</span>
      </button>
      <button type="button" class="stat-card tone-warn" data-dash-nav="tasks">
        <span class="stat-value">${dueWeek.length}</span>
        <span class="stat-label">Deadlines in 7 days</span>
      </button>
      <button type="button" class="stat-card tone-bad" data-dash-nav="tasks">
        <span class="stat-value">${overdueTasks.length}</span>
        <span class="stat-label">Overdue tasks</span>
      </button>
      <button type="button" class="stat-card tone-cyan" data-dash-nav="focus">
        <span class="stat-value">${todayFocusMins}m</span>
        <span class="stat-label">Focus today (goal ${focusGoal}m)</span>
      </button>
    </div>

    <div class="grid-2" style="margin-bottom:18px;">
      <div class="card" style="margin-bottom:0;">
        <div class="card-header">
          <h3 class="card-title">Daily Focus Goal</h3>
          <span class="badge cyan">${focusPct}% · ${todayFocusMins}/${focusGoal} min</span>
        </div>
        <div class="progress-track" role="progressbar" aria-valuenow="${focusPct}" aria-valuemin="0" aria-valuemax="100" aria-label="Daily focus goal progress">
          <div class="progress-fill" style="width:${focusPct}%;"></div>
        </div>
      </div>
      <div class="card" style="margin-bottom:0;">
        <div class="card-header">
          <h3 class="card-title">Academic Task Completion</h3>
          <span class="badge good">${taskPct}% · ${completedTasks.length}/${store.tasks.length} done</span>
        </div>
        <div class="progress-track" role="progressbar" aria-valuenow="${taskPct}" aria-valuemin="0" aria-valuemax="100" aria-label="Academic task completion">
          <div class="progress-fill" style="width:${taskPct}%;"></div>
        </div>
      </div>
    </div>

    ${overdueTasks.length ? `
      <div class="card card-accent-bad">
        <div class="card-header">
          <h3 class="card-title">Overdue Deadlines — Needs Attention</h3>
          <button type="button" class="link-btn" data-dash-nav="tasks">Manage tasks</button>
        </div>
        <ul class="item-list">
          ${overdueTasks.slice(0, 4).map((t) => {
            const cd = deadlineCountdown(t);
            return `
              <li class="item-row">
                <span class="module-dot" style="background:${esc(t.module_color || "#C81E3A")};margin-top:6px;"></span>
                <div class="item-body">
                  <div class="item-title">${esc(t.title)}</div>
                  <div class="item-meta">
                    <span class="badge neutral">${esc(t.module_code || "General")}</span>
                    <span class="badge bad">${esc(cd.label)}</span>
                    <span class="badge neutral">${esc(t.type)}</span>
                  </div>
                </div>
              </li>
            `;
          }).join("")}
        </ul>
      </div>
    ` : ""}

    <div class="grid-main-side">
      <div class="card">
        <div class="card-header">
          <h3 class="card-title">📅 Upcoming Study Sessions ${todaySessions.length ? `(${todaySessions.length} today)` : ""}</h3>
          <button type="button" class="link-btn" data-dash-nav="planner">Open Study Planner</button>
        </div>
        ${upcomingSessions.length ? `
          <ul class="item-list">
            ${upcomingSessions.slice(0, 5).map((s) => `
              <li class="item-row">
                <span class="module-dot" style="background:${esc(s.module_color || "#7657E8")};margin-top:6px;"></span>
                <div class="item-body">
                  <div class="item-title">${esc(s.topic)}</div>
                  <div class="item-meta">
                    <span class="badge primary">${esc(s.module_code || "Module")}</span>
                    <span>${formatDateShort(s.session_date)} at ${esc(s.start_time)}</span>
                    <span>${s.duration_mins} min</span>
                    ${s.recurrence !== "none" ? `<span class="badge cyan">Repeats ${esc(s.recurrence)}</span>` : ""}
                  </div>
                </div>
              </li>
            `).join("")}
          </ul>
        ` : `
          <div class="empty-state">
            <p>No study sessions scheduled yet. Make dedicated time for learning!</p>
            <button type="button" class="btn primary sm" data-dash-nav="planner">Schedule a study session</button>
          </div>
        `}
        ${missedSessions.length ? `
          <div class="info-banner warn" style="margin-top:12px;margin-bottom:0;">
            You have <strong>${missedSessions.length} missed study session(s)</strong>. <button type="button" class="link-btn" data-dash-nav="planner" style="padding:0 4px;">Reschedule now</button>
          </div>
        ` : ""}
      </div>

      <div class="card">
        <div class="card-header">
          <h3 class="card-title">✅ Upcoming Deadlines</h3>
          <button type="button" class="link-btn" data-dash-nav="tasks">View all tasks</button>
        </div>
        ${pendingTasks.filter((t) => daysUntil(t.due_date) >= 0).length ? `
          <ul class="item-list">
            ${pendingTasks.filter((t) => daysUntil(t.due_date) >= 0).slice(0, 5).map((t) => {
              const cd = deadlineCountdown(t);
              return `
                <li class="item-row">
                  <span class="module-dot" style="background:${esc(t.module_color || "#438BFF")};margin-top:6px;"></span>
                  <div class="item-body">
                    <div class="item-title">${esc(t.title)}</div>
                    <div class="item-meta">
                      <span class="badge neutral">${esc(t.module_code || "General")}</span>
                      <span class="badge ${cd.cls}">${esc(cd.label)}</span>
                    </div>
                  </div>
                </li>
              `;
            }).join("")}
          </ul>
        ` : `
          <div class="empty-state">
            <p>No upcoming deadlines. Add assignments, tests, or exams in My Tasks.</p>
          </div>
        `}
      </div>
    </div>
  `;

  el.querySelectorAll("[data-dash-nav]").forEach((btn) => {
    btn.addEventListener("click", () => navigate(btn.dataset.dashNav));
  });
  document.getElementById("dashPlanBtn")?.addEventListener("click", () => navigate("planner", { openNew: true }));
  document.getElementById("dashTaskBtn")?.addEventListener("click", () => navigate("tasks", { openNew: true }));
  document.getElementById("dashFocusBtn")?.addEventListener("click", () => navigate("focus"));
  document.getElementById("dashVerifyLink")?.addEventListener("click", () => navigate("settings"));
}
