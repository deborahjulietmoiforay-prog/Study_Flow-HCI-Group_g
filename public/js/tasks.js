// StudyFlow Academic Tasks & Deadlines

import { api } from "./api.js";
import { store, notify } from "./state.js";
import { playTone } from "./a11y.js";
import { closeModal, confirmAction, daysUntil, deadlineCountdown, esc, openModal, readFileAsBase64, toast, todayStr } from "./ui.js";

const PRIO_META = {
  high: { sym: "▲", label: "High", cls: "bad", rank: 0 },
  med: { sym: "●", label: "Medium", cls: "warn", rank: 1 },
  low: { sym: "▼", label: "Low", cls: "good", rank: 2 }
};

let statusFilter = "all";
let moduleFilter = "all";
let searchQuery = "";
let sortBy = "due";

function derivedStatus(t) {
  if (t.status === "completed") return "completed";
  if (daysUntil(t.due_date) < 0) return "overdue";
  return t.status || "not_started";
}

export function openTaskModal(existing = null, onSaved = null) {
  const isEdit = Boolean(existing);
  const modOpts = `<option value="">No specific module</option>` + store.modules.map((m) =>
    `<option value="${esc(m.id)}" ${existing?.module_id === m.id ? "selected" : ""}>${esc(m.code)} — ${esc(m.name)}</option>`
  ).join("");

  openModal(isEdit ? "Edit academic task" : "Add academic task / deadline", `
    <form id="taskModalForm" novalidate>
      <div class="field">
        <label for="tkTitle">Task title</label>
        <input id="tkTitle" type="text" maxlength="120" placeholder="e.g. HCI Usability Report" value="${esc(existing?.title || "")}" required>
      </div>
      <div class="form-row">
        <div class="field">
          <label for="tkType">Category</label>
          <select id="tkType">
            ${["assignment", "test", "quiz", "project", "exam"].map((ty) =>
              `<option value="${ty}" ${(existing?.type || "assignment") === ty ? "selected" : ""}>${ty[0].toUpperCase() + ty.slice(1)}</option>`
            ).join("")}
          </select>
        </div>
        <div class="field">
          <label for="tkModule">Module</label>
          <select id="tkModule">${modOpts}</select>
        </div>
      </div>
      <div class="form-row">
        <div class="field">
          <label for="tkDate">Due date</label>
          <input id="tkDate" type="date" value="${esc(existing?.due_date || todayStr())}" required>
        </div>
        <div class="field">
          <label for="tkTime">Due time</label>
          <input id="tkTime" type="time" value="${esc(existing?.due_time || "23:59")}">
        </div>
      </div>
      <div class="form-row">
        <div class="field">
          <label for="tkPrio">Priority</label>
          <select id="tkPrio">
            <option value="high" ${existing?.priority === "high" ? "selected" : ""}>▲ High</option>
            <option value="med" ${(existing?.priority || "med") === "med" ? "selected" : ""}>● Medium</option>
            <option value="low" ${existing?.priority === "low" ? "selected" : ""}>▼ Low</option>
          </select>
        </div>
        <div class="field">
          <label for="tkStatus">Status</label>
          <select id="tkStatus">
            <option value="not_started" ${(existing?.status || "not_started") === "not_started" ? "selected" : ""}>Not started</option>
            <option value="in_progress" ${existing?.status === "in_progress" ? "selected" : ""}>In progress</option>
            <option value="completed" ${existing?.status === "completed" ? "selected" : ""}>Completed</option>
          </select>
        </div>
      </div>
      <div class="field">
        <label for="tkDesc">Description / brief (optional)</label>
        <textarea id="tkDesc" rows="3" placeholder="Submission instructions, topics covered, or notes...">${esc(existing?.description || "")}</textarea>
      </div>
      <div class="field">
        <label for="tkFile">Attach document (optional · PDF, DOCX, TXT, Image · max 4 MB)</label>
        <input id="tkFile" type="file" accept=".pdf,.txt,.md,.doc,.docx,.png,.jpg,.jpeg,.webp">
        ${existing?.attachment_name ? `<span class="muted small">Current attachment: ${esc(existing.attachment_name)}</span>` : ""}
      </div>
      <div id="tkErr" class="err-msg" role="alert"></div>
      <div class="form-actions" style="justify-content:flex-end;">
        <button type="button" class="btn" id="tkCancel">Cancel</button>
        <button type="submit" id="tkSave" class="btn primary">${isEdit ? "Save changes" : "Add task"}</button>
      </div>
    </form>
  `, (body) => {
    body.querySelector("#tkCancel").addEventListener("click", closeModal);
    body.querySelector("#taskModalForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const errEl = body.querySelector("#tkErr");
      const btn = body.querySelector("#tkSave");
      errEl.textContent = "";
      btn.disabled = true;
      try {
        const fileInput = body.querySelector("#tkFile");
        const attachment = fileInput.files?.[0] ? await readFileAsBase64(fileInput.files[0]) : undefined;
        const payload = {
          title: body.querySelector("#tkTitle").value.trim(),
          type: body.querySelector("#tkType").value,
          moduleId: body.querySelector("#tkModule").value || null,
          dueDate: body.querySelector("#tkDate").value,
          dueTime: body.querySelector("#tkTime").value || "23:59",
          priority: body.querySelector("#tkPrio").value,
          status: body.querySelector("#tkStatus").value,
          description: body.querySelector("#tkDesc").value.trim(),
          attachment
        };
        if (isEdit) {
          const res = await api(`/api/tasks/${existing.id}`, { method: "PATCH", body: payload });
          if (res.task) {
            const idx = store.tasks.findIndex((t) => t.id === existing.id);
            if (idx !== -1) store.tasks[idx] = res.task;
          }
          toast("Task updated.");
        } else {
          const res = await api("/api/tasks", { method: "POST", body: payload });
          if (res.task) store.tasks.push(res.task);
          toast(res._queuedOffline ? "Saved locally (will sync when online)." : "Academic task added.");
        }
        playTone("success");
        closeModal();
        notify("tasks");
        onSaved?.();
      } catch (err) {
        errEl.textContent = err.message;
        playTone("error");
      } finally {
        btn.disabled = false;
      }
    });
  });
}

export function renderTasks(opts = {}) {
  const el = document.getElementById("view-tasks");
  if (!el) return;

  const list = store.tasks
    .filter((t) => {
      const ds = derivedStatus(t);
      if (statusFilter !== "all" && ds !== statusFilter) return false;
      if (moduleFilter !== "all" && (t.module_id || "none") !== moduleFilter) return false;
      if (searchQuery) {
        const hay = `${t.title} ${t.description || ""} ${t.module_name || ""} ${t.module_code || ""} ${t.type}`.toLowerCase();
        if (!hay.includes(searchQuery)) return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (sortBy === "priority") {
        return (PRIO_META[a.priority]?.rank ?? 1) - (PRIO_META[b.priority]?.rank ?? 1) || a.due_date.localeCompare(b.due_date);
      }
      return `${a.due_date} ${a.due_time}`.localeCompare(`${b.due_date} ${b.due_time}`);
    });

  const counts = {
    all: store.tasks.length,
    not_started: store.tasks.filter((t) => derivedStatus(t) === "not_started").length,
    in_progress: store.tasks.filter((t) => derivedStatus(t) === "in_progress").length,
    overdue: store.tasks.filter((t) => derivedStatus(t) === "overdue").length,
    completed: store.tasks.filter((t) => derivedStatus(t) === "completed").length
  };

  el.innerHTML = `
    <div class="page-header">
      <div>
        <h2 id="h-tasks" tabindex="-1">My Tasks &amp; Deadlines</h2>
        <p class="muted small">Track assignments, tests, quizzes, projects, and examinations separately from study sessions.</p>
      </div>
      <div class="page-header-actions">
        <button type="button" id="btnAddTask" class="btn primary">+ Add task</button>
      </div>
    </div>

    <div class="card">
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px;" role="group" aria-label="Filter by status">
        ${[
          ["all", `All (${counts.all})`],
          ["not_started", `Not started (${counts.not_started})`],
          ["in_progress", `In progress (${counts.in_progress})`],
          ["overdue", `Overdue (${counts.overdue})`],
          ["completed", `Completed (${counts.completed})`]
        ].map(([k, lbl]) => `
          <button type="button" class="chip js-tf ${statusFilter === k ? "active" : ""}" data-f="${k}" aria-pressed="${statusFilter === k}">${lbl}</button>
        `).join("")}
      </div>

      <div class="form-row">
        <div class="field" style="flex:2;">
          <label for="tkSearch" class="sr">Search tasks</label>
          <input id="tkSearch" type="search" placeholder="Search tasks by title, type, or module..." value="${esc(searchQuery)}">
        </div>
        <div class="field">
          <label for="tkModFilter" class="sr">Filter by module</label>
          <select id="tkModFilter">
            <option value="all">All modules</option>
            ${store.modules.map((m) => `<option value="${esc(m.id)}" ${moduleFilter === m.id ? "selected" : ""}>${esc(m.code)} — ${esc(m.name)}</option>`).join("")}
          </select>
        </div>
        <div class="field">
          <label for="tkSort" class="sr">Sort tasks</label>
          <select id="tkSort">
            <option value="due" ${sortBy === "due" ? "selected" : ""}>Sort: Closest deadline</option>
            <option value="priority" ${sortBy === "priority" ? "selected" : ""}>Sort: Priority</option>
          </select>
        </div>
      </div>

      ${list.length ? `
        <ul class="item-list">
          ${list.map((t) => {
            const p = PRIO_META[t.priority] || PRIO_META.med;
            const cd = deadlineCountdown(t);
            const ds = derivedStatus(t);
            const statusLabel = ds === "not_started" ? "Not started" : ds === "in_progress" ? "In progress" : ds === "completed" ? "Completed" : "Overdue";
            return `
              <li class="item-row ${t.status === "completed" ? "completed" : ""}">
                <input type="checkbox" class="js-tk-check" data-id="${esc(t.id)}" ${t.status === "completed" ? "checked" : ""}
                  aria-label="Mark ${esc(t.title)} as ${t.status === "completed" ? "incomplete" : "completed"}"
                  style="width:22px;height:22px;margin-top:3px;accent-color:var(--primary);cursor:pointer;">
                <div class="item-body">
                  <div class="item-title">${esc(t.title)}</div>
                  ${t.description ? `<p class="muted small" style="margin:3px 0 0;">${esc(t.description)}</p>` : ""}
                  <div class="item-meta">
                    <span class="badge neutral"><span class="module-dot" style="background:${esc(t.module_color || "#7657E8")};"></span>${esc(t.module_code || "General")}</span>
                    <span class="badge secondary">${esc(t.type)}</span>
                    <span class="badge ${cd.cls}">${esc(cd.label)}</span>
                    <span class="badge ${p.cls}">${p.sym} ${p.label}</span>
                    <span class="badge ${ds === "overdue" ? "bad" : ds === "completed" ? "good" : "neutral"}">${statusLabel}</span>
                    ${t.is_sample ? `<span class="badge primary">Sample</span>` : ""}
                    ${t.attachment_path ? `<a href="/api/files/${esc(t.attachment_path)}" target="_blank" rel="noopener" class="badge cyan">📎 ${esc(t.attachment_name)}</a>` : ""}
                  </div>
                </div>
                <div class="item-actions">
                  <button type="button" class="btn sm js-tk-edit" data-id="${esc(t.id)}">Edit</button>
                  <button type="button" class="btn sm danger js-tk-del" data-id="${esc(t.id)}">Delete</button>
                </div>
              </li>
            `;
          }).join("")}
        </ul>
      ` : `
        <div class="empty-state">
          <p>No tasks match the current filter.</p>
          <button type="button" id="btnEmptyTask" class="btn primary sm">+ Add academic task</button>
        </div>
      `}
    </div>
  `;

  document.getElementById("btnAddTask")?.addEventListener("click", () => openTaskModal(null, renderTasks));
  document.getElementById("btnEmptyTask")?.addEventListener("click", () => openTaskModal(null, renderTasks));

  el.querySelectorAll(".js-tf").forEach((b) => {
    b.addEventListener("click", () => { statusFilter = b.dataset.f; renderTasks(); });
  });
  document.getElementById("tkSearch")?.addEventListener("input", (e) => { searchQuery = e.target.value.trim().toLowerCase(); renderTasks(); });
  document.getElementById("tkModFilter")?.addEventListener("change", (e) => { moduleFilter = e.target.value; renderTasks(); });
  document.getElementById("tkSort")?.addEventListener("change", (e) => { sortBy = e.target.value; renderTasks(); });

  el.querySelectorAll(".js-tk-check").forEach((cb) => {
    cb.addEventListener("change", async () => {
      const t = store.tasks.find((x) => x.id === cb.dataset.id);
      if (!t) return;
      const prevStatus = t.status;
      const nextStatus = cb.checked ? "completed" : "not_started";
      t.status = nextStatus;
      try {
        await api(`/api/tasks/${t.id}`, { method: "PATCH", body: { status: nextStatus } });
        playTone(cb.checked ? "complete" : "nav");
        notify("tasks");
        renderTasks();
        toast(cb.checked ? `Completed: ${t.title}` : `Reopened: ${t.title}`, async () => {
          t.status = prevStatus;
          await api(`/api/tasks/${t.id}`, { method: "PATCH", body: { status: prevStatus } });
          notify("tasks");
          renderTasks();
          toast("Task status undone.");
        });
      } catch (err) { toast(err.message); }
    });
  });

  el.querySelectorAll(".js-tk-edit").forEach((btn) => {
    btn.addEventListener("click", () => {
      const t = store.tasks.find((x) => x.id === btn.dataset.id);
      if (t) openTaskModal(t, renderTasks);
    });
  });

  el.querySelectorAll(".js-tk-del").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const t = store.tasks.find((x) => x.id === btn.dataset.id);
      if (!t) return;
      const ok = await confirmAction("Delete task?", `Delete "${t.title}"? You can undo right after deleting.`, "Delete task");
      if (!ok) return;
      const backup = { ...t };
      try {
        await api(`/api/tasks/${t.id}`, { method: "DELETE" });
        store.tasks = store.tasks.filter((x) => x.id !== t.id);
        playTone("delete");
        notify("tasks");
        renderTasks();
        toast(`Deleted: ${backup.title}`, async () => {
          const res = await api("/api/tasks", {
            method: "POST",
            body: {
              title: backup.title, type: backup.type, moduleId: backup.module_id,
              dueDate: backup.due_date, dueTime: backup.due_time, priority: backup.priority,
              status: backup.status, description: backup.description
            }
          });
          if (res.task) store.tasks.push(res.task);
          notify("tasks");
          renderTasks();
          toast("Task restored.");
        });
      } catch (err) { toast(err.message); }
    });
  });

  if (opts.openNew) openTaskModal(null, renderTasks);
}
