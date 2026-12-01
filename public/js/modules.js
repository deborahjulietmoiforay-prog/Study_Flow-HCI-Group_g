// StudyFlow My Modules Management

import { api } from "./api.js";
import { store, notify } from "./state.js";
import { playTone } from "./a11y.js";
import { closeModal, confirmAction, esc, openModal, toast } from "./ui.js";

const MODULE_COLORS = ["#7657E8", "#438BFF", "#32C5D2", "#FF6B81", "#15803D", "#D97706", "#EC4899", "#0EA5E9"];

export function openModuleModal(existing = null, onSaved = null) {
  const isEdit = Boolean(existing);
  openModal(isEdit ? "Edit module" : "Add university module", `
    <form id="modForm" novalidate>
      <div class="form-row">
        <div class="field" style="max-width:170px;">
          <label for="mCode">Module code</label>
          <input id="mCode" type="text" maxlength="20" placeholder="e.g. CS204" value="${esc(existing?.code || "")}" required>
        </div>
        <div class="field">
          <label for="mName">Module name</label>
          <input id="mName" type="text" maxlength="80" placeholder="e.g. Human Computer Interaction" value="${esc(existing?.name || "")}" required>
        </div>
      </div>
      <div class="form-row">
        <div class="field">
          <label for="mLecturer">Lecturer name (optional)</label>
          <input id="mLecturer" type="text" maxlength="80" placeholder="e.g. Dr. Mensah" value="${esc(existing?.lecturer || "")}">
        </div>
        <div class="field" style="max-width:200px;">
          <label for="mGoal">Weekly study goal (mins)</label>
          <input id="mGoal" type="number" min="15" max="2400" step="15" value="${existing?.weekly_goal_mins || 180}">
        </div>
      </div>
      <div class="field">
        <label for="mColor">Module colour</label>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
          <input id="mColor" type="color" value="${esc(existing?.color || "#7657E8")}" style="width:56px;padding:4px;">
          ${MODULE_COLORS.map((c) => `
            <button type="button" class="btn sm js-color-swatch" data-color="${c}" aria-label="Pick colour ${c}" style="min-width:36px;background:${c};border-color:${c};"></button>
          `).join("")}
        </div>
      </div>
      <div id="modErr" class="err-msg" role="alert"></div>
      <div class="form-actions" style="justify-content:flex-end;">
        <button type="button" class="btn" id="modCancel">Cancel</button>
        <button type="submit" class="btn primary">${isEdit ? "Save changes" : "Add module"}</button>
      </div>
    </form>
  `, (body) => {
    body.querySelectorAll(".js-color-swatch").forEach((sw) => {
      sw.addEventListener("click", () => { body.querySelector("#mColor").value = sw.dataset.color; });
    });
    body.querySelector("#modCancel").addEventListener("click", closeModal);
    body.querySelector("#modForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const errEl = body.querySelector("#modErr");
      errEl.textContent = "";
      const payload = {
        code: body.querySelector("#mCode").value.trim(),
        name: body.querySelector("#mName").value.trim(),
        lecturer: body.querySelector("#mLecturer").value.trim(),
        weeklyGoalMins: Number(body.querySelector("#mGoal").value) || 180,
        color: body.querySelector("#mColor").value
      };
      try {
        if (isEdit) {
          const res = await api(`/api/modules/${existing.id}`, { method: "PATCH", body: payload });
          if (res.module) {
            const idx = store.modules.findIndex((m) => m.id === existing.id);
            if (idx !== -1) store.modules[idx] = res.module;
          }
          toast(`Module updated: ${payload.code}`);
        } else {
          const res = await api("/api/modules", { method: "POST", body: payload });
          if (res.module) store.modules.unshift(res.module);
          toast(`Module added: ${payload.code}`);
        }
        playTone("success");
        closeModal();
        notify("modules");
        onSaved?.();
      } catch (err) {
        errEl.textContent = err.message;
        playTone("error");
      }
    });
  });
}

export function renderModules() {
  const el = document.getElementById("view-modules");
  if (!el) return;

  el.innerHTML = `
    <div class="page-header">
      <div>
        <h2 id="h-modules" tabindex="-1">My Modules</h2>
        <p class="muted small">Manage your university courses, colour coding, lecturers, and weekly study goals.</p>
      </div>
      <div class="page-header-actions">
        <button type="button" id="btnAddModule" class="btn primary">+ Add module</button>
      </div>
    </div>

    ${store.modules.length ? `
      <div class="grid-3">
        ${store.modules.map((m) => {
          const taskCnt = store.tasks.filter((t) => t.module_id === m.id && t.status !== "completed").length;
          const sessCnt = store.sessions.filter((s) => s.module_id === m.id && s.status === "scheduled").length;
          return `
            <article class="card" style="border-top:5px solid ${esc(m.color)};margin-bottom:0;">
              <div class="card-header">
                <span class="badge neutral" style="font-weight:800;">${esc(m.code)}</span>
                ${m.is_sample ? `<span class="badge primary">Sample</span>` : ""}
              </div>
              <h3 style="font-size:1.1em;margin-bottom:6px;">${esc(m.name)}</h3>
              <p class="muted small" style="margin-bottom:10px;">
                ${m.lecturer ? `Lecturer: ${esc(m.lecturer)}` : "No lecturer added"} · Goal: ${m.weekly_goal_mins || 180} min/wk
              </p>
              <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px;">
                <span class="badge secondary">${taskCnt} pending task${taskCnt === 1 ? "" : "s"}</span>
                <span class="badge cyan">${sessCnt} study session${sessCnt === 1 ? "" : "s"}</span>
              </div>
              <div class="form-actions">
                <button type="button" class="btn sm js-edit-mod" data-id="${esc(m.id)}">Edit</button>
                <button type="button" class="btn sm danger js-del-mod" data-id="${esc(m.id)}">Delete</button>
              </div>
            </article>
          `;
        }).join("")}
      </div>
    ` : `
      <div class="card empty-state">
        <h3>No modules yet</h3>
        <p class="muted">Register your university modules first so you can colour-code tasks, study sessions, and revision notes.</p>
        <button type="button" id="btnEmptyAddMod" class="btn primary" style="margin-top:10px;">+ Add your first module</button>
      </div>
    `}
  `;

  document.getElementById("btnAddModule")?.addEventListener("click", () => openModuleModal(null, renderModules));
  document.getElementById("btnEmptyAddMod")?.addEventListener("click", () => openModuleModal(null, renderModules));

  el.querySelectorAll(".js-edit-mod").forEach((btn) => {
    btn.addEventListener("click", () => {
      const mod = store.modules.find((m) => m.id === btn.dataset.id);
      if (mod) openModuleModal(mod, renderModules);
    });
  });

  el.querySelectorAll(".js-del-mod").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const mod = store.modules.find((m) => m.id === btn.dataset.id);
      if (!mod) return;
      const ok = await confirmAction("Delete module?", `Remove "${mod.code} ${mod.name}"? Existing tasks and notes will remain unlinked.`, "Delete module");
      if (!ok) return;
      try {
        await api(`/api/modules/${mod.id}`, { method: "DELETE" });
        store.modules = store.modules.filter((m) => m.id !== mod.id);
        playTone("delete");
        toast(`Module ${mod.code} deleted.`);
        notify("modules");
        renderModules();
      } catch (err) { toast(err.message); }
    });
  });
}
