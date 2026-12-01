// StudyFlow Revision Centre (Notes, Flashcards, Quiz Centre, Topic Mastery)

import { api } from "./api.js";
import { store } from "./state.js";
import { playTone } from "./a11y.js";
import { closeModal, confirmAction, esc, openModal, readFileAsBase64, toast } from "./ui.js";

let revTab = "notes"; // "notes" | "flashcards" | "quizzes"
let revSearch = "";
let revModFilter = "all";
let cardIndex = 0;
let cardFlipped = false;

export function renderRevision() {
  const el = document.getElementById("view-revision");
  if (!el) return;

  const modOpts = `<option value="all">All modules</option>` + store.modules.map((m) =>
    `<option value="${esc(m.id)}" ${revModFilter === m.id ? "selected" : ""}>${esc(m.code)} — ${esc(m.name)}</option>`
  ).join("");

  let bodyHtml = "";
  if (revTab === "notes") {
    const notes = store.notes.filter((n) => {
      if (revModFilter !== "all" && n.module_id !== revModFilter) return false;
      if (revSearch && !`${n.title} ${n.content}`.toLowerCase().includes(revSearch)) return false;
      return true;
    });
    bodyHtml = `
      <div class="card">
        <div class="card-header">
          <h3 class="card-title">Revision Notes &amp; Topic Mastery (${notes.length})</h3>
          <button type="button" id="btnNewNote" class="btn primary sm">+ New note</button>
        </div>
        ${notes.length ? `
          <div class="grid-2">
            ${notes.map((n) => `
              <article class="card" style="background:var(--bg);margin-bottom:0;">
                <div class="card-header">
                  <span class="badge neutral"><span class="module-dot" style="background:${esc(n.module_color || "#7657E8")};"></span>${esc(n.module_code || "General")}</span>
                  <span class="badge ${n.topic_status === "mastered" ? "good" : n.topic_status === "revising" ? "warn" : "primary"}">${n.topic_status === "mastered" ? "Understood" : n.topic_status === "revising" ? "Needs revision" : "Saved topic"}</span>
                </div>
                <h4 style="margin-bottom:6px;">${esc(n.title)}</h4>
                <p class="small" style="white-space:pre-line;max-height:110px;overflow:hidden;margin-bottom:10px;">${esc(n.content)}</p>
                ${n.attachment_path ? `<p class="small"><a href="/api/files/${esc(n.attachment_path)}" target="_blank" rel="noopener">📎 ${esc(n.attachment_name)}</a></p>` : ""}
                <div class="form-actions">
                  <button type="button" class="btn sm js-note-toggle" data-id="${esc(n.id)}">${n.topic_status === "mastered" ? "Mark needs revision" : "Mark understood"}</button>
                  <button type="button" class="btn sm js-note-edit" data-id="${esc(n.id)}">Edit</button>
                  <button type="button" class="btn sm danger js-note-del" data-id="${esc(n.id)}">Delete</button>
                </div>
              </article>
            `).join("")}
          </div>
        ` : `<div class="empty-state"><p>No revision notes yet. Create structured notes by module or upload a PDF study sheet.</p></div>`}
      </div>
    `;
  } else if (revTab === "flashcards") {
    const cards = store.flashcards.filter((c) => {
      if (revModFilter !== "all" && c.module_id !== revModFilter) return false;
      if (revSearch && !`${c.front} ${c.back}`.toLowerCase().includes(revSearch)) return false;
      return true;
    });
    if (cardIndex >= cards.length) cardIndex = 0;
    const cur = cards[cardIndex];
    bodyHtml = `
      <div class="card">
        <div class="card-header">
          <h3 class="card-title">Flashcards (${cards.length})</h3>
          <button type="button" id="btnNewCard" class="btn primary sm">+ Add flashcard</button>
        </div>
        ${cur ? `
          <div style="max-width:560px;margin:0 auto;">
            <p class="muted small" style="text-align:center;margin-bottom:8px;">
              Card ${cardIndex + 1} of ${cards.length} · <span class="badge neutral">${esc(cur.module_code || "General")}</span> · <span class="badge ${cur.confidence === "mastered" ? "good" : "warn"}">${esc(cur.confidence)}</span>
            </p>
            <button type="button" id="fcFlipStage" class="flashcard-stage" style="width:100%;" aria-label="Flip flashcard">
              <span class="badge primary" style="margin-bottom:10px;">${cardFlipped ? "Answer" : "Question — Click to flip"}</span>
              <div style="font-size:1.2em;font-weight:700;">${esc(cardFlipped ? cur.back : cur.front)}</div>
            </button>
            <div class="form-actions" style="justify-content:center;margin-top:14px;">
              <button type="button" id="fcPrev" class="btn sm">← Prev</button>
              <button type="button" id="fcMarkLearn" class="btn sm">Still revising</button>
              <button type="button" id="fcMarkMaster" class="btn sm primary">I know this</button>
              <button type="button" id="fcNext" class="btn sm">Next →</button>
              <button type="button" id="fcDel" class="btn sm danger">Delete</button>
            </div>
          </div>
        ` : `<div class="empty-state"><p>No flashcards yet. Add key definitions and formulas to test your recall.</p></div>`}
      </div>
    `;
  } else {
    const quizzes = store.quizzes.filter((q) => revModFilter === "all" || q.module_id === revModFilter);
    bodyHtml = `
      <div class="card">
        <div class="card-header">
          <h3 class="card-title">Quiz Centre (${quizzes.length})</h3>
          <button type="button" id="btnNewQuiz" class="btn primary sm">+ Create quiz</button>
        </div>
        ${quizzes.length ? `
          <ul class="item-list">
            ${quizzes.map((q) => `
              <li class="item-row">
                <div class="item-body">
                  <div class="item-title">${esc(q.title)}</div>
                  <div class="item-meta">
                    <span class="badge neutral">${esc(q.module_code || "General")}</span>
                    <span>${q.questions?.length || 0} questions</span>
                    ${q.last_score != null ? `<span class="badge good">Last score: ${q.last_score}% (${q.attempts} attempt${q.attempts === 1 ? "" : "s"})</span>` : `<span class="badge warn">Not attempted yet</span>`}
                  </div>
                </div>
                <div class="item-actions">
                  <button type="button" class="btn sm primary js-run-quiz" data-id="${esc(q.id)}">Take quiz</button>
                  <button type="button" class="btn sm danger js-del-quiz" data-id="${esc(q.id)}">Delete</button>
                </div>
              </li>
            `).join("")}
          </ul>
        ` : `<div class="empty-state"><p>No quizzes yet. Build a practice quiz to test your exam readiness.</p></div>`}
      </div>
    `;
  }

  el.innerHTML = `
    <div class="page-header">
      <div>
        <h2 id="h-revision" tabindex="-1">Revision Centre</h2>
        <p class="muted small">Organise study notes, flashcards, practice quizzes, and track topics you have mastered.</p>
      </div>
    </div>

    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;margin-bottom:14px;">
      <div class="subtabs" role="tablist" aria-label="Revision sections">
        <button type="button" class="subtab js-rtab ${revTab === "notes" ? "active" : ""}" data-rt="notes">Notes (${store.notes.length})</button>
        <button type="button" class="subtab js-rtab ${revTab === "flashcards" ? "active" : ""}" data-rt="flashcards">Flashcards (${store.flashcards.length})</button>
        <button type="button" class="subtab js-rtab ${revTab === "quizzes" ? "active" : ""}" data-rt="quizzes">Quiz Centre (${store.quizzes.length})</button>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <input id="revSearchInput" type="search" placeholder="Search materials..." value="${esc(revSearch)}" style="min-height:40px;padding:6px 10px;border:2px solid var(--border);border-radius:8px;background:var(--surface);color:var(--text);">
        <select id="revModSel" aria-label="Filter by module" style="min-height:40px;padding:6px 10px;border:2px solid var(--border);border-radius:8px;background:var(--surface);color:var(--text);">${modOpts}</select>
      </div>
    </div>

    ${bodyHtml}
  `;

  el.querySelectorAll(".js-rtab").forEach((b) => b.addEventListener("click", () => { revTab = b.dataset.rt; cardFlipped = false; renderRevision(); }));
  document.getElementById("revSearchInput")?.addEventListener("input", (e) => { revSearch = e.target.value.trim().toLowerCase(); renderRevision(); });
  document.getElementById("revModSel")?.addEventListener("change", (e) => { revModFilter = e.target.value; cardIndex = 0; renderRevision(); });

  // Notes handlers
  document.getElementById("btnNewNote")?.addEventListener("click", () => openNoteModal());
  el.querySelectorAll(".js-note-edit").forEach((b) => b.addEventListener("click", () => {
    const n = store.notes.find((x) => x.id === b.dataset.id);
    if (n) openNoteModal(n);
  }));
  el.querySelectorAll(".js-note-toggle").forEach((b) => b.addEventListener("click", async () => {
    const n = store.notes.find((x) => x.id === b.dataset.id);
    if (!n) return;
    const next = n.topic_status === "mastered" ? "revising" : "mastered";
    await api(`/api/notes/${n.id}`, { method: "PATCH", body: { topicStatus: next } });
    n.topic_status = next;
    playTone("success");
    renderRevision();
  }));
  el.querySelectorAll(".js-note-del").forEach((b) => b.addEventListener("click", async () => {
    if (!await confirmAction("Delete note?", "Remove this revision note permanently?", "Delete")) return;
    await api(`/api/notes/${b.dataset.id}`, { method: "DELETE" });
    store.notes = store.notes.filter((x) => x.id !== b.dataset.id);
    renderRevision();
    toast("Note deleted.");
  }));

  // Flashcards handlers
  document.getElementById("btnNewCard")?.addEventListener("click", openCardModal);
  document.getElementById("fcFlipStage")?.addEventListener("click", () => { cardFlipped = !cardFlipped; renderRevision(); });
  document.getElementById("fcPrev")?.addEventListener("click", () => { cardIndex = (cardIndex - 1 + store.flashcards.length) % Math.max(1, store.flashcards.length); cardFlipped = false; renderRevision(); });
  document.getElementById("fcNext")?.addEventListener("click", () => { cardIndex = (cardIndex + 1) % Math.max(1, store.flashcards.length); cardFlipped = false; renderRevision(); });
  const rateCard = async (conf) => {
    const cards = store.flashcards.filter((c) => revModFilter === "all" || c.module_id === revModFilter);
    const cur = cards[cardIndex];
    if (!cur) return;
    await api(`/api/flashcards/${cur.id}`, { method: "PATCH", body: { confidence: conf } });
    cur.confidence = conf;
    cardIndex = (cardIndex + 1) % Math.max(1, cards.length);
    cardFlipped = false;
    playTone("success");
    renderRevision();
  };
  document.getElementById("fcMarkLearn")?.addEventListener("click", () => rateCard("learning"));
  document.getElementById("fcMarkMaster")?.addEventListener("click", () => rateCard("mastered"));
  document.getElementById("fcDel")?.addEventListener("click", async () => {
    const cards = store.flashcards.filter((c) => revModFilter === "all" || c.module_id === revModFilter);
    const cur = cards[cardIndex];
    if (!cur) return;
    await api(`/api/flashcards/${cur.id}`, { method: "DELETE" });
    store.flashcards = store.flashcards.filter((x) => x.id !== cur.id);
    cardIndex = 0;
    cardFlipped = false;
    renderRevision();
    toast("Flashcard deleted.");
  });

  // Quizzes handlers
  document.getElementById("btnNewQuiz")?.addEventListener("click", openQuizCreateModal);
  el.querySelectorAll(".js-run-quiz").forEach((b) => b.addEventListener("click", () => {
    const q = store.quizzes.find((x) => x.id === b.dataset.id);
    if (q) openQuizRunner(q);
  }));
  el.querySelectorAll(".js-del-quiz").forEach((b) => b.addEventListener("click", async () => {
    if (!await confirmAction("Delete quiz?", "Remove this practice quiz?", "Delete")) return;
    await api(`/api/quizzes/${b.dataset.id}`, { method: "DELETE" });
    store.quizzes = store.quizzes.filter((x) => x.id !== b.dataset.id);
    renderRevision();
    toast("Quiz deleted.");
  }));
}

function openNoteModal(existing = null) {
  const isEdit = Boolean(existing);
  const modOpts = `<option value="">General</option>` + store.modules.map((m) =>
    `<option value="${esc(m.id)}" ${existing?.module_id === m.id ? "selected" : ""}>${esc(m.code)} — ${esc(m.name)}</option>`
  ).join("");
  openModal(isEdit ? "Edit revision note" : "New revision note", `
    <form id="noteForm">
      <div class="field"><label for="ntTitle">Topic / Note title</label><input id="ntTitle" type="text" value="${esc(existing?.title || "")}" required></div>
      <div class="form-row">
        <div class="field"><label for="ntMod">Module</label><select id="ntMod">${modOpts}</select></div>
        <div class="field"><label for="ntStatus">Understanding status</label>
          <select id="ntStatus">
            <option value="revising" ${(existing?.topic_status || "revising") === "revising" ? "selected" : ""}>Needs further revision</option>
            <option value="mastered" ${existing?.topic_status === "mastered" ? "selected" : ""}>Understood / Mastered</option>
            <option value="saved" ${existing?.topic_status === "saved" ? "selected" : ""}>Saved important topic</option>
          </select>
        </div>
      </div>
      <div class="field"><label for="ntBody">Revision notes</label><textarea id="ntBody" rows="6">${esc(existing?.content || "")}</textarea></div>
      ${!isEdit ? `<div class="field"><label for="ntFile">Attach PDF / TXT / MD (optional · max 4 MB)</label><input id="ntFile" type="file" accept=".pdf,.txt,.md"></div>` : ""}
      <div class="form-actions" style="justify-content:flex-end;">
        <button type="button" class="btn" id="ntCancel">Cancel</button>
        <button type="submit" class="btn primary">Save note</button>
      </div>
    </form>
  `, (body) => {
    body.querySelector("#ntCancel").addEventListener("click", closeModal);
    body.querySelector("#noteForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      try {
        const fInput = body.querySelector("#ntFile");
        const attachment = fInput?.files?.[0] ? await readFileAsBase64(fInput.files[0]) : undefined;
        const payload = {
          title: body.querySelector("#ntTitle").value.trim(),
          moduleId: body.querySelector("#ntMod").value || null,
          topicStatus: body.querySelector("#ntStatus").value,
          content: body.querySelector("#ntBody").value,
          attachment
        };
        if (isEdit) {
          await api(`/api/notes/${existing.id}`, { method: "PATCH", body: payload });
        } else {
          await api("/api/notes", { method: "POST", body: payload });
        }
        const fresh = await api("/api/notes");
        store.notes = fresh.notes || [];
        closeModal();
        renderRevision();
        toast(isEdit ? "Note updated." : "Revision note saved.");
      } catch (err) { toast(err.message); }
    });
  });
}

function openCardModal() {
  const modOpts = `<option value="">General</option>` + store.modules.map((m) => `<option value="${esc(m.id)}">${esc(m.code)} — ${esc(m.name)}</option>`).join("");
  openModal("Add flashcard", `
    <form id="cardForm">
      <div class="field"><label for="fcMod">Module</label><select id="fcMod">${modOpts}</select></div>
      <div class="field"><label for="fcFront">Front (Question / Term)</label><textarea id="fcFront" rows="2" required></textarea></div>
      <div class="field"><label for="fcBack">Back (Answer / Explanation)</label><textarea id="fcBack" rows="3" required></textarea></div>
      <div class="form-actions" style="justify-content:flex-end;">
        <button type="button" class="btn" id="fcCancel">Cancel</button>
        <button type="submit" class="btn primary">Save flashcard</button>
      </div>
    </form>
  `, (body) => {
    body.querySelector("#fcCancel").addEventListener("click", closeModal);
    body.querySelector("#cardForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      try {
        await api("/api/flashcards", {
          method: "POST",
          body: {
            moduleId: body.querySelector("#fcMod").value || null,
            front: body.querySelector("#fcFront").value.trim(),
            back: body.querySelector("#fcBack").value.trim()
          }
        });
        const fresh = await api("/api/flashcards");
        store.flashcards = fresh.flashcards || [];
        closeModal();
        renderRevision();
        toast("Flashcard added.");
      } catch (err) { toast(err.message); }
    });
  });
}

function openQuizCreateModal() {
  const modOpts = `<option value="">General</option>` + store.modules.map((m) => `<option value="${esc(m.id)}">${esc(m.code)} — ${esc(m.name)}</option>`).join("");
  openModal("Create practice quiz", `
    <form id="qzForm">
      <div class="form-row">
        <div class="field"><label for="qzTitle">Quiz title</label><input id="qzTitle" type="text" placeholder="e.g. Week 4 Algorithms Check" required></div>
        <div class="field"><label for="qzMod">Module</label><select id="qzMod">${modOpts}</select></div>
      </div>
      <div class="field"><label for="qzQ1">Question 1</label><input id="qzQ1" type="text" placeholder="Enter question..." required></div>
      <div class="form-row">
        <div class="field"><label for="qzA">Option A (Correct)</label><input id="qzA" type="text" required></div>
        <div class="field"><label for="qzB">Option B</label><input id="qzB" type="text" required></div>
      </div>
      <div class="form-row">
        <div class="field"><label for="qzC">Option C</label><input id="qzC" type="text" required></div>
        <div class="field"><label for="qzD">Option D</label><input id="qzD" type="text" required></div>
      </div>
      <div class="form-actions" style="justify-content:flex-end;">
        <button type="button" class="btn" id="qzCancel">Cancel</button>
        <button type="submit" class="btn primary">Create quiz</button>
      </div>
    </form>
  `, (body) => {
    body.querySelector("#qzCancel").addEventListener("click", closeModal);
    body.querySelector("#qzForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      try {
        await api("/api/quizzes", {
          method: "POST",
          body: {
            title: body.querySelector("#qzTitle").value.trim(),
            moduleId: body.querySelector("#qzMod").value || null,
            questions: [{
              q: body.querySelector("#qzQ1").value.trim(),
              options: [
                body.querySelector("#qzA").value.trim(),
                body.querySelector("#qzB").value.trim(),
                body.querySelector("#qzC").value.trim(),
                body.querySelector("#qzD").value.trim()
              ],
              answer: 0
            }]
          }
        });
        const fresh = await api("/api/quizzes");
        store.quizzes = fresh.quizzes || [];
        closeModal();
        renderRevision();
        toast("Quiz created.");
      } catch (err) { toast(err.message); }
    });
  });
}

function openQuizRunner(quiz) {
  openModal(quiz.title, `
    <form id="qzRunForm">
      ${quiz.questions.map((q, qi) => `
        <fieldset class="sus-q">
          <legend>${qi + 1}. ${esc(q.q)}</legend>
          ${q.options.map((opt, oi) => `
            <label class="check-row" style="min-height:36px;">
              <input type="radio" name="q_${qi}" value="${oi}" required>
              <span>${esc(opt)}</span>
            </label>
          `).join("")}
        </fieldset>
      `).join("")}
      <div class="form-actions" style="justify-content:flex-end;">
        <button type="button" class="btn" id="qzRunCancel">Cancel</button>
        <button type="submit" class="btn primary">Submit answers</button>
      </div>
    </form>
  `, (body) => {
    body.querySelector("#qzRunCancel").addEventListener("click", closeModal);
    body.querySelector("#qzRunForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      let correct = 0;
      quiz.questions.forEach((q, qi) => {
        const picked = body.querySelector(`input[name="q_${qi}"]:checked`);
        if (picked && Number(picked.value) === q.answer) correct += 1;
      });
      const pct = Math.round((correct / quiz.questions.length) * 100);
      await api(`/api/quizzes/${quiz.id}/attempt`, { method: "POST", body: { score: pct } });
      quiz.last_score = pct;
      quiz.attempts = (quiz.attempts || 0) + 1;
      closeModal();
      renderRevision();
      playTone("complete");
      toast(`Quiz complete: ${correct}/${quiz.questions.length} (${pct}%)`);
    });
  });
}
