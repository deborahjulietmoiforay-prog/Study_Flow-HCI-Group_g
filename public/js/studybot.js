// StudyFlow StudyBot AI (Secure Server-Side Gemini Proxy + Clearly-Labelled Offline Fallback)

import { api } from "./api.js";
import { store } from "./state.js";
import { playTone, speak, startVoiceRecognition } from "./a11y.js";
import { confirmAction, esc, formatMarkdownLite, readFileAsBase64, toast } from "./ui.js";

let botBusy = false;
let explanationLevel = "standard";
let promptMode = "general";
let pendingDoc = null;

export function renderStudyBot(navigate) {
  const el = document.getElementById("view-studybot");
  if (!el) return;

  const isGemini = Boolean(store.capabilities.geminiConfigured);

  el.innerHTML = `
    <div class="page-header">
      <div>
        <h2 id="h-studybot" tabindex="-1">StudyBot AI Assistant</h2>
        <p class="muted small">
          <span class="badge good">● ${isGemini ? "Gemini AI Active" : "StudyBot Ready"}</span>
          Ask about StudyFlow, academic concepts, study plans, quizzes, flashcards, or summarise uploaded notes.
        </p>
      </div>
      <div class="page-header-actions">
        <button type="button" id="sbReadLast" class="btn sm">🔊 Read last reply</button>
        <button type="button" id="sbClear" class="btn sm danger">Clear chat</button>
      </div>
    </div>

    <div class="card" style="padding:14px;margin-bottom:14px;">
      <div class="form-row" style="margin:0;">
        <div class="field" style="margin:0;">
          <label for="sbLevel">Explanation level</label>
          <select id="sbLevel">
            <option value="beginner" ${explanationLevel === "beginner" ? "selected" : ""}>Simple / Beginner</option>
            <option value="standard" ${explanationLevel === "standard" ? "selected" : ""}>University Standard</option>
            <option value="advanced" ${explanationLevel === "advanced" ? "selected" : ""}>Deep / Exam Prep</option>
          </select>
        </div>
        <div class="field" style="margin:0;">
          <label for="sbMode">Assistance focus</label>
          <select id="sbMode">
            <option value="general" ${promptMode === "general" ? "selected" : ""}>General Q&amp;A / Concept Help</option>
            <option value="study_plan" ${promptMode === "study_plan" ? "selected" : ""}>Study Plan Recommendation</option>
            <option value="quiz" ${promptMode === "quiz" ? "selected" : ""}>Practice Quiz Generation</option>
            <option value="flashcards" ${promptMode === "flashcards" ? "selected" : ""}>Flashcard Generation</option>
          </select>
        </div>
        <div class="field" style="margin:0;">
          <label for="sbDoc">Attach notes / PDF to summarise (optional)</label>
          <input id="sbDoc" type="file" accept=".pdf,.txt,.md">
        </div>
      </div>
    </div>

    <div class="chat-shell">
      <div id="sbLog" class="chat-messages" role="log" aria-live="polite" aria-label="StudyBot conversation">
        ${store.chatHistory.length ? store.chatHistory.map((m) => `
          <div class="chat-bubble ${m.role === "user" ? "user" : "bot"}">
            ${m.role === "bot" ? `<div class="muted small" style="margin-bottom:4px;font-weight:700;">StudyBot · ${m.source === "gemini" ? "Gemini AI" : m.source === "wikipedia" ? "Direct Knowledge (Wikipedia)" : "StudyFlow Assistant"}</div>` : ""}
            ${formatMarkdownLite(m.content)}
          </div>
        `).join("") : `
          <div class="chat-bubble bot">
            <p><strong>Hi! I'm StudyBot.</strong> Ask me anything — how to use StudyFlow, what deadlines are coming up, a personalised study plan, academic concepts (e.g. <em>"What is Human Computer Interaction?"</em>), or attach your notes to summarise them.</p>
          </div>
        `}
      </div>

      <div style="display:flex;gap:6px;padding:8px 12px;overflow-x:auto;border-top:1px solid var(--border);background:var(--surface);">
        ${[
          "How do I schedule a study session?",
          "What is overdue?",
          "How do I enable reminders?",
          "Explain Human Computer Interaction",
          "Create a 3-question quiz on Data Structures"
        ].map((q) => `<button type="button" class="chip js-sb-sug">${esc(q)}</button>`).join("")}
      </div>

      <form id="sbForm" class="chat-composer">
        <label for="sbInput" class="sr">Ask StudyBot</label>
        <input id="sbInput" type="text" maxlength="2000" autocomplete="off" placeholder="Ask StudyFlow help or any study question...">
        <button type="button" id="sbMic" class="btn sm" aria-label="Speak question to StudyBot">🎤 Voice</button>
        <button type="submit" id="sbSend" class="btn primary" ${botBusy ? "disabled" : ""}>${botBusy ? "Thinking..." : "Send"}</button>
      </form>
    </div>
  `;

  const log = document.getElementById("sbLog");
  if (log) log.scrollTop = log.scrollHeight;

  document.getElementById("sbLevel")?.addEventListener("change", (e) => { explanationLevel = e.target.value; });
  document.getElementById("sbMode")?.addEventListener("change", (e) => { promptMode = e.target.value; });
  document.getElementById("sbDoc")?.addEventListener("change", async (e) => {
    const f = e.target.files?.[0];
    if (!f) { pendingDoc = null; return; }
    try {
      pendingDoc = await readFileAsBase64(f);
      toast(`Attached "${f.name}" for your next message.`);
    } catch (err) { toast(err.message); e.target.value = ""; }
  });

  const sendMessage = async (text) => {
    const msg = String(text || "").trim();
    if (!msg || botBusy) return;
    botBusy = true;
    const docToSend = pendingDoc;
    pendingDoc = null;

    store.chatHistory.push({ role: "user", content: msg + (docToSend ? ` [Attached: ${docToSend.name}]` : ""), source: "user" });
    renderStudyBot(navigate);

    try {
      const res = await api("/api/ai/chat", {
        method: "POST",
        body: { message: msg, level: explanationLevel, mode: promptMode, document: docToSend }
      });
      store.chatHistory.push({ role: "bot", content: res.reply, source: res.source });
      botBusy = false;
      renderStudyBot(navigate);

      if (res.actions && res.actions.length) {
        const lastBubble = document.querySelector("#sbLog .chat-bubble.bot:last-child");
        if (lastBubble) {
          const row = document.createElement("div");
          row.style.cssText = "display:flex;gap:6px;flex-wrap:wrap;margin-top:8px;";
          for (const a of res.actions) {
            const b = document.createElement("button");
            b.type = "button";
            b.className = "chip";
            b.textContent = a.label;
            b.addEventListener("click", () => navigate(a.route));
            row.appendChild(b);
          }
          lastBubble.appendChild(row);
        }
      }
      playTone("success");
      speak(res.reply);
    } catch (err) {
      botBusy = false;
      store.chatHistory.push({ role: "bot", content: `Could not reach StudyBot server: ${err.message}`, source: "offline" });
      renderStudyBot(navigate);
      playTone("error");
    }
  };

  document.getElementById("sbForm")?.addEventListener("submit", (e) => {
    e.preventDefault();
    const inp = document.getElementById("sbInput");
    const val = inp.value;
    inp.value = "";
    sendMessage(val);
  });

  el.querySelectorAll(".js-sb-sug").forEach((b) => {
    b.addEventListener("click", () => sendMessage(b.textContent));
  });

  document.getElementById("sbMic")?.addEventListener("click", () => {
    const r = startVoiceRecognition((transcript) => sendMessage(transcript), "Listening for your StudyBot question...");
    if (!r.supported) toast(r.message);
  });

  document.getElementById("sbReadLast")?.addEventListener("click", () => {
    const last = [...store.chatHistory].reverse().find((m) => m.role === "bot");
    if (!last) return toast("No StudyBot replies to read yet.");
    speak(last.content, { force: true, sr: true });
  });

  document.getElementById("sbClear")?.addEventListener("click", async () => {
    const ok = await confirmAction("Clear StudyBot conversation?", "This deletes your saved chat history with StudyBot.", "Clear chat");
    if (!ok) return;
    await api("/api/ai/history", { method: "DELETE" });
    store.chatHistory = [];
    renderStudyBot(navigate);
    toast("Conversation cleared.");
  });
}
