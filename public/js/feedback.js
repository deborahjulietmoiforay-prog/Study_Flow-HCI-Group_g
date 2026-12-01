// StudyFlow Usability Testing & Feedback (System Usability Scale — Brooke, 1996)

import { api } from "./api.js";
import { store } from "./state.js";
import { playTone } from "./a11y.js";
import { confirmAction, esc, toast } from "./ui.js";

const SUS_ITEMS = [
  "I think that I would like to use StudyFlow frequently.",
  "I found StudyFlow unnecessarily complex.",
  "I thought StudyFlow was easy to use.",
  "I think that I would need the support of a technical person to be able to use StudyFlow.",
  "I found the various functions in StudyFlow were well integrated.",
  "I thought there was too much inconsistency in StudyFlow.",
  "I would imagine that most people would learn to use StudyFlow very quickly.",
  "I found StudyFlow very cumbersome to use.",
  "I felt very confident using StudyFlow.",
  "I needed to learn a lot of things before I could get going with StudyFlow."
];

function susAdjective(score) {
  if (score == null) return "–";
  if (score >= 85) return "Excellent";
  if (score >= 71) return "Good";
  if (score >= 51) return "OK";
  return "Poor";
}

export function renderFeedback() {
  const el = document.getElementById("view-feedback");
  if (!el) return;

  const fb = store.feedback || { responses: [], count: 0, average: null };
  const avgStr = fb.average != null ? fb.average.toFixed(1) : "–";

  el.innerHTML = `
    <div class="page-header">
      <div>
        <h2 id="h-feedback" tabindex="-1">Usability Testing &amp; Feedback (SUS)</h2>
        <p class="muted small">Standard 10-question System Usability Scale (Brooke, 1996) scored on a 0–100 scale. Evaluation target goal: above 68.</p>
      </div>
      <div class="page-header-actions">
        <button type="button" id="btnExportSus" class="btn sm" ${fb.count ? "" : "disabled"}>Download CSV</button>
        <button type="button" id="btnClearSus" class="btn sm danger" ${fb.count ? "" : "disabled"}>Clear responses</button>
      </div>
    </div>

    <div class="info-banner">
      <strong>Privacy Notice:</strong> Please use an anonymous participant code (e.g. <code>P1</code>) rather than sensitive personal information. Responses are stored privately under your account for academic usability evaluation.
    </div>

    <div class="grid-3" style="margin-bottom:18px;">
      <div class="stat-card static tone-primary"><span class="stat-value">${fb.count}</span><span class="stat-label">Responses recorded</span></div>
      <div class="stat-card static tone-good"><span class="stat-value">${avgStr}</span><span class="stat-label">Average SUS score (0–100)</span></div>
      <div class="stat-card static tone-cyan"><span class="stat-value">${susAdjective(fb.average)}</span><span class="stat-label">Bangor et al. (2009) rating</span></div>
    </div>

    <div class="grid-main-side">
      <form id="susForm" class="card" novalidate>
        <h3 class="card-title" style="margin-bottom:12px;">Submit Usability Evaluation</h3>
        <div class="form-row">
          <div class="field">
            <label for="susCode">Participant code (optional)</label>
            <input id="susCode" type="text" maxlength="40" placeholder="e.g. P1">
          </div>
          <div class="field">
            <label for="susRole">Participant type</label>
            <select id="susRole">
              <option value="Student">Student</option>
              <option value="Lecturer">Lecturer</option>
              <option value="Accessibility Tester">Accessibility Tester</option>
              <option value="Other">Other</option>
            </select>
          </div>
        </div>
        <p class="muted small" style="margin-bottom:10px;">Rate each statement from <strong>1 (Strongly disagree)</strong> to <strong>5 (Strongly agree)</strong>:</p>
        ${SUS_ITEMS.map((text, i) => `
          <fieldset class="sus-q" data-q="${i}">
            <legend>${i + 1}. ${esc(text)}</legend>
            <div class="sus-scale">
              <span class="muted small">Disagree</span>
              ${[1, 2, 3, 4, 5].map((v) => `
                <label>
                  <input type="radio" name="sus_${i}" value="${v}" aria-label="Question ${i + 1}: ${v} of 5">
                  <span class="sus-opt" aria-hidden="true">${v}</span>
                </label>
              `).join("")}
              <span class="muted small">Agree</span>
            </div>
          </fieldset>
        `).join("")}
        <div class="field">
          <label for="susComment">Think-aloud notes / improvement suggestions (optional)</label>
          <textarea id="susComment" rows="3" maxlength="500" placeholder="What worked well? Where did you hesitate or encounter an error?"></textarea>
        </div>
        <div id="susErr" class="err-msg" role="alert" style="margin-bottom:10px;"></div>
        <button type="submit" class="btn primary">Submit SUS response</button>
      </form>

      <div class="card">
        <h3 class="card-title" style="margin-bottom:10px;">Recorded Responses</h3>
        ${fb.responses.length ? `
          <ul class="item-list">
            ${fb.responses.map((r) => `
              <li class="item-row">
                <div class="item-body">
                  <div class="item-title">${esc(r.participant_code)} — SUS ${Number(r.score).toFixed(1)} (${susAdjective(r.score)})</div>
                  <div class="item-meta">
                    <span class="badge neutral">${esc(r.participant_role)}</span>
                    <span>${new Date(r.created_at).toLocaleDateString()}</span>
                  </div>
                  ${r.comment ? `<p class="muted small" style="margin-top:4px;">“${esc(r.comment)}”</p>` : ""}
                </div>
              </li>
            `).join("")}
          </ul>
        ` : `<div class="empty-state"><p>No usability evaluations submitted yet.</p></div>`}
      </div>
    </div>
  `;

  document.getElementById("susForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const errEl = document.getElementById("susErr");
    errEl.textContent = "";
    const answers = [];
    let firstMissing = null;
    el.querySelectorAll(".sus-q").forEach((fs, idx) => {
      const picked = fs.querySelector(`input[name="sus_${idx}"]:checked`);
      if (picked) {
        fs.classList.remove("invalid");
        answers.push(Number(picked.value));
      } else {
        fs.classList.add("invalid");
        if (!firstMissing) firstMissing = fs;
      }
    });
    if (firstMissing) {
      errEl.textContent = `Please answer all 10 SUS statements (${10 - answers.length} remaining).`;
      firstMissing.querySelector("input")?.focus();
      playTone("error");
      return;
    }
    try {
      const res = await api("/api/feedback", {
        method: "POST",
        body: {
          participantCode: document.getElementById("susCode").value.trim() || "Anonymous",
          participantRole: document.getElementById("susRole").value,
          answers,
          comment: document.getElementById("susComment").value.trim()
        }
      });
      store.feedback = await api("/api/feedback");
      playTone("complete");
      renderFeedback();
      toast(`Thank you! Recorded SUS score: ${Number(res.score).toFixed(1)} (${susAdjective(res.score)}).`);
    } catch (err) {
      errEl.textContent = err.message;
      playTone("error");
    }
  });

  document.getElementById("btnExportSus")?.addEventListener("click", () => {
    const csvEsc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const header = ["Participant", "Role", "Date", ...SUS_ITEMS.map((_, i) => `Q${i + 1}`), "SUS Score", "Rating", "Comment"];
    const rows = fb.responses.map((r) => [
      r.participant_code, r.participant_role, r.created_at.slice(0, 10),
      ...(r.answers || []), r.score, susAdjective(r.score), r.comment || ""
    ]);
    const csv = [header, ...rows].map((row) => row.map(csvEsc).join(",")).join("\r\n");
    const blob = new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "studyflow-sus-results.csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    toast("SUS results exported as CSV.");
  });

  document.getElementById("btnClearSus")?.addEventListener("click", async () => {
    if (!await confirmAction("Delete all SUS responses?", "This permanently removes all recorded usability responses.", "Delete all")) return;
    await api("/api/feedback", { method: "DELETE" });
    store.feedback = { responses: [], count: 0, average: null };
    renderFeedback();
    toast("All SUS responses cleared.");
  });
}
