// StudyFlow Progress & Analytics (Accessible Charts + Weekly/Monthly Reports)

import { api } from "./api.js";
import { store } from "./state.js";
import { esc } from "./ui.js";

let reportRange = "week"; // "week" | "month"

export async function renderAnalytics() {
  const el = document.getElementById("view-analytics");
  if (!el) return;

  el.innerHTML = `<div class="card"><div class="skeleton" style="width:45%;margin-bottom:10px;"></div><div class="skeleton" style="width:85%;"></div></div>`;

  try {
    const data = await api(`/api/analytics?range=${reportRange}`);
    store.analytics = data;
    const s = data.summary;
    const maxDay = Math.max(15, ...data.daily.map((d) => d.minutes));
    const maxMod = Math.max(30, ...data.byModule.map((m) => Math.max(m.minutes, m.goalMins || 60)));

    el.innerHTML = `
      <div class="page-header">
        <div>
          <h2 id="h-analytics" tabindex="-1">Progress &amp; Analytics</h2>
          <p class="muted small">Measured strictly from your recorded study sessions, focus logs, and academic tasks.</p>
        </div>
        <div class="subtabs" role="tablist" aria-label="Report period" style="margin:0;">
          <button type="button" class="subtab js-an-range ${reportRange === "week" ? "active" : ""}" data-r="week">Weekly Report</button>
          <button type="button" class="subtab js-an-range ${reportRange === "month" ? "active" : ""}" data-r="month">Monthly Report</button>
        </div>
      </div>

      <div class="grid-4" style="margin-bottom:18px;">
        <div class="stat-card static tone-primary"><span class="stat-value">${s.totalStudyHours}h</span><span class="stat-label">Total recorded study hours</span></div>
        <div class="stat-card static tone-cyan"><span class="stat-value">${s.rangeFocusMins}m</span><span class="stat-label">Focus minutes (${reportRange === "week" ? "7d" : "30d"})</span></div>
        <div class="stat-card static tone-good"><span class="stat-value">${s.completedSessions}</span><span class="stat-label">Completed sessions (${s.missedSessions} missed)</span></div>
        <div class="stat-card static tone-secondary"><span class="stat-value">${s.completedTasks}/${s.totalTasks}</span><span class="stat-label">Academic tasks completed</span></div>
      </div>

      <div class="grid-2">
        <section class="card" aria-labelledby="anDailyHeading">
          <div class="card-header">
            <h3 id="anDailyHeading" class="card-title">Last 7 Days Focus Consistency</h3>
            <span class="badge cyan">${s.activeDaysLast7}/7 active days</span>
          </div>
          <div class="bar-chart" role="img" aria-label="Bar chart of daily focus minutes over the last 7 days">
            ${data.daily.map((d) => {
              const pct = Math.round((d.minutes / maxDay) * 100);
              return `
                <div class="bar-row">
                  <span><strong>${esc(d.label)}</strong> <span class="muted small">${esc(d.date.slice(5))}</span></span>
                  <div class="bar-track"><div class="bar-fill" style="width:${pct}%;background:var(--secondary);"></div></div>
                  <span style="text-align:right;font-weight:700;">${d.minutes}m</span>
                </div>
              `;
            }).join("")}
          </div>
          <details style="margin-top:12px;">
            <summary class="small muted" style="cursor:pointer;">Text alternative (screen-reader table)</summary>
            <table class="sf-table" style="margin-top:8px;">
              <thead><tr><th>Date</th><th>Focus minutes</th></tr></thead>
              <tbody>${data.daily.map((d) => `<tr><td>${esc(d.date)}</td><td>${d.minutes} min</td></tr>`).join("")}</tbody>
            </table>
          </details>
        </section>

        <section class="card" aria-labelledby="anModHeading">
          <div class="card-header">
            <h3 id="anModHeading" class="card-title">Module-by-Module Study Time (${reportRange === "week" ? "7d" : "30d"})</h3>
          </div>
          ${data.byModule.length ? `
            <div class="bar-chart" role="img" aria-label="Bar chart of study minutes per module">
              ${data.byModule.map((m) => {
                const pct = Math.min(100, Math.round((m.minutes / maxMod) * 100));
                return `
                  <div class="bar-row">
                    <span><span class="module-dot" style="background:${esc(m.color)};margin-right:6px;"></span><strong>${esc(m.code)}</strong></span>
                    <div class="bar-track"><div class="bar-fill" style="width:${pct}%;background:${esc(m.color)};"></div></div>
                    <span style="text-align:right;font-weight:700;">${m.minutes}m</span>
                  </div>
                `;
              }).join("")}
            </div>
            <details style="margin-top:12px;">
              <summary class="small muted" style="cursor:pointer;">Text alternative (module breakdown)</summary>
              <table class="sf-table" style="margin-top:8px;">
                <thead><tr><th>Module</th><th>Recorded</th><th>Weekly Goal</th></tr></thead>
                <tbody>${data.byModule.map((m) => `<tr><td>${esc(m.code)} — ${esc(m.name)}</td><td>${m.minutes} min</td><td>${m.goalMins} min</td></tr>`).join("")}</tbody>
              </table>
            </details>
          ` : `<div class="empty-state"><p>Add modules and log study or focus sessions to see module analytics.</p></div>`}
        </section>
      </div>

      <div class="info-banner" style="margin-top:6px;">
        <strong>Data Integrity Note:</strong> StudyFlow only reports your recorded study time, focus sessions, and task completion. It does not invent or estimate official university grades.
      </div>
    `;

    el.querySelectorAll(".js-an-range").forEach((b) => {
      b.addEventListener("click", () => { reportRange = b.dataset.r; renderAnalytics(); });
    });
  } catch (err) {
    el.innerHTML = `<div class="card"><p class="text-bad">Could not load analytics: ${esc(err.message)}</p></div>`;
  }
}
