"use strict";

const config = require("../env");
const { db, makeId } = require("../db");
const {
  sendJson,
  readJsonBody,
  getAuthenticatedUser,
  saveBase64Upload,
  extractReadableTextFromBuffer
} = require("../http-helpers");

function calcSusScore(answers) {
  const sum = answers.reduce((acc, val, idx) => acc + (idx % 2 === 0 ? val - 1 : 5 - val), 0);
  return sum * 2.5;
}

function summarizeTextDirectly(rawText, docName) {
  const sentences = String(rawText || "")
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 25 && s.length < 280);
  if (!sentences.length) {
    return `I received **${docName}**, but couldn't extract readable text from it (it may be a scanned image PDF). Try pasting key paragraphs or uploading a text/markdown file.`;
  }
  const top = sentences.slice(0, 6);
  return `**Summary of ${docName}:**\n` + top.map((s) => `- ${s}`).join("\n");
}

function extractTopicQuery(question) {
  return String(question || "")
    .replace(/^(?:please\s+)?(?:can you\s+)?(?:tell me\s+)?(?:what is|what are|who is|who was|define|explain|describe|summarise|summarize|help me understand|create a .*? quiz on|make flashcards (?:for|on|about)|teach me about)\s+/i, "")
    .replace(/[?!.]+$/g, "")
    .trim();
}

async function fetchWikipediaSummary(rawQuestion) {
  const topic = extractTopicQuery(rawQuestion);
  if (topic.length < 2) return null;
  const headers = { "User-Agent": "StudyFlow-Student-Platform/2.0 (Educational Study Assistant)" };
  try {
    const searchUrl = `https://en.wikipedia.org/w/api.php?action=opensearch&search=${encodeURIComponent(topic)}&limit=3&namespace=0&format=json`;
    const sRes = await fetch(searchUrl, { headers, signal: AbortSignal.timeout(7000) });
    if (!sRes.ok) return null;
    const sData = await sRes.json();
    const bestTitle = Array.isArray(sData?.[1]) && sData[1][0] ? sData[1][0] : topic;

    const sumUrl = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(bestTitle.replace(/ /g, "_"))}`;
    const res = await fetch(sumUrl, { headers, signal: AbortSignal.timeout(7000) });
    if (!res.ok) return null;
    const data = await res.json();
    if (!data?.extract) return null;
    return { title: data.title || bestTitle, extract: data.extract, url: data.content_urls?.desktop?.page || "" };
  } catch {
    return null;
  }
}

async function answerWithDirectEngine(question, uid, mode, level, docContext, docName) {
  const q = String(question || "").toLowerCase();
  const tasks = db.prepare("SELECT title, type, due_date, status, priority FROM tasks WHERE user_id = ? ORDER BY due_date ASC").all(uid);
  const sessions = db.prepare("SELECT topic, session_date, start_time, duration_mins, status FROM study_sessions WHERE user_id = ? ORDER BY session_date ASC").all(uid);
  const modules = db.prepare("SELECT code, name FROM modules WHERE user_id = ?").all(uid);
  const pendingTasks = tasks.filter((t) => t.status !== "completed");
  const todayStr = new Date().toISOString().slice(0, 10);
  const overdue = pendingTasks.filter((t) => t.due_date < todayStr);

  // 1. Document summarisation
  if (docName && docContext) {
    return {
      reply: summarizeTextDirectly(docContext.replace(/^[\s\S]*?content:\n/, ""), docName),
      actions: [{ label: "Save to Revision Notes", route: "revision" }],
      source: "direct"
    };
  }

  // 2. StudyFlow App Support
  if (/\b(add|create).*\bmodule\b/.test(q)) {
    return {
      reply: "To add a module:\n1. Open **My Modules** in the sidebar.\n2. Click **+ Add module**.\n3. Enter the module code (e.g. CS204), name, colour, optional lecturer, and weekly study goal.\n4. Click **Add module**.",
      actions: [{ label: "Open My Modules", route: "modules" }],
      source: "direct"
    };
  }
  if (/\b(schedule|plan|add).*\b(study|session)\b|\bstudy planner\b/.test(q) && /\bhow\b|\bwhere\b/.test(q)) {
    return {
      reply: "To schedule a study session:\n1. Open **Study Planner**.\n2. Click **+ Schedule study session**.\n3. Pick your module, topic, date, start time, duration (15–90 min), reminder lead time, and repeat rule.\n4. Click **Save study session**.",
      actions: [{ label: "Open Study Planner", route: "planner" }],
      source: "direct"
    };
  }
  if (/\bdeadline\b|\btask\b|\bassignment\b/.test(q) && /\bhow\b|\bchange\b|\bedit\b|\badd\b/.test(q)) {
    return {
      reply: "To add or edit an academic deadline:\n1. Open **My Tasks**.\n2. Click **+ Add task** (or **Edit** on an existing task).\n3. Set the type (Assignment, Test, Quiz, Project, Exam), due date/time, priority, and status.\n4. Save your changes.",
      actions: [{ label: "Open My Tasks", route: "tasks" }],
      source: "direct"
    };
  }
  if (/\bfocus\b|\btimer\b|\bpomodoro\b/.test(q) && /\bhow\b|\buse\b|\bwork\b/.test(q)) {
    return {
      reply: "To use the **Focus Room**:\n1. Open **Focus Room**.\n2. Choose a preset (15, 25, 30, 45, 60 min) or custom duration, plus optional background ambience.\n3. Select your module/topic and press **Start**.\n4. When finished, confirm whether you completed your study activity to log it.",
      actions: [{ label: "Open Focus Room", route: "focus" }],
      source: "direct"
    };
  }
  if (/\breminder\b|\bnotification\b|\balert\b/.test(q) && /\bhow\b|\benable\b|\bturn on\b/.test(q)) {
    return {
      reply: "To enable reminders:\n1. Open **Notifications**.\n2. Click **Enable browser notifications** and allow permission.\n3. Choose your default reminder lead time (e.g. 15 minutes before a session) and click **Save preferences**.",
      actions: [{ label: "Open Notifications", route: "notifications" }],
      source: "direct"
    };
  }
  if (/\b(weekly )?progress\b|\banalytics\b|\bstats\b/.test(q)) {
    return {
      reply: `Your **Progress & Analytics** dashboard tracks study hours, completed/missed sessions, and module-by-module time. Right now you have **${modules.length} module(s)**, **${pendingTasks.length} pending task(s)**, and **${sessions.filter((s) => s.status === "scheduled").length} scheduled study session(s)**.`,
      actions: [{ label: "Open Progress & Analytics", route: "analytics" }],
      source: "direct"
    };
  }
  if (/\boverdue\b|\bwhat('s| is) due\b|\bwhat should i (do|study)\b/.test(q) || mode === "study_plan") {
    const lines = ["Here is your personalised StudyFlow action plan:"];
    if (overdue.length) {
      lines.push(`1. **Clear ${overdue.length} overdue item(s) first:** ${overdue.slice(0, 2).map((t) => `**${t.title}** (due ${t.due_date})`).join(", ")}.`);
    } else {
      lines.push("1. **Great news:** You have no overdue tasks.");
    }
    const nextDue = pendingTasks.filter((t) => t.due_date >= todayStr).slice(0, 2);
    if (nextDue.length) {
      lines.push(`2. **Upcoming deadlines to prepare for:** ${nextDue.map((t) => `**${t.title}** (${t.due_date})`).join(", ")}.`);
    }
    const nextSess = sessions.filter((s) => s.status === "scheduled" && s.session_date >= todayStr)[0];
    lines.push(nextSess
      ? `3. **Next planned study session:** **${nextSess.topic}** on ${nextSess.session_date} at ${nextSess.start_time} (${nextSess.duration_mins} min).`
      : "3. **Schedule a 25–45 min study block** in the Study Planner for your highest-priority module.");
    lines.push("4. **Start a Focus Room session** to make immediate progress without distractions.");
    return {
      reply: lines.join("\n"),
      actions: [{ label: "Open Study Planner", route: "planner" }, { label: "Start Focus Room", route: "focus" }],
      source: "direct"
    };
  }

  // 3. Direct keyless knowledge lookup (Wikipedia public REST API)
  const wiki = await fetchWikipediaSummary(question);
  if (wiki) {
    const sentences = wiki.extract.split(/(?<=[.!?])\s+/).filter(Boolean);
    if (mode === "flashcards" || /\bflashcard/i.test(q)) {
      return {
        reply: `**Flashcards for ${wiki.title}** *(Source: Wikipedia)*:\n` +
          `- **Q:** What is ${wiki.title}?\n  **A:** ${sentences[0] || wiki.extract}\n` +
          (sentences[1] ? `- **Q:** Key detail about ${wiki.title}?\n  **A:** ${sentences[1]}\n` : "") +
          (sentences[2] ? `- **Q:** Additional fact on ${wiki.title}?\n  **A:** ${sentences[2]}` : ""),
        actions: [{ label: "Open Flashcards", route: "revision" }],
        source: "wikipedia"
      };
    }
    if (mode === "quiz" || /\bquiz\b/i.test(q)) {
      return {
        reply: `**Quick Self-Check on ${wiki.title}** *(Source: Wikipedia)*:\n` +
          `1. In your own words, define **${wiki.title}**.\n` +
          `2. Explain one key concept or application related to **${wiki.title}**.\n\n` +
          `**Reference Answer:** ${sentences.slice(0, 3).join(" ")}`,
        actions: [{ label: "Open Quiz Centre", route: "revision" }],
        source: "wikipedia"
      };
    }
    const detail = level === "beginner" ? sentences.slice(0, 2).join(" ") : sentences.slice(0, 4).join(" ");
    return {
      reply: `**${wiki.title}**\n\n${detail}\n\n*Direct knowledge source: Wikipedia*`,
      actions: [{ label: "Save to Revision Notes", route: "revision" }],
      source: "wikipedia"
    };
  }

  // 4. Friendly general study & app fallback (never nags for an API key)
  return {
    reply:
      "I can help you with both **StudyFlow** and your **academic topics**! Try asking:\n" +
      "- **Academic concepts:** \"What is Human Computer Interaction?\" or \"Explain binary search\"\n" +
      "- **Personal study plan:** \"What should I study next?\" or \"What is overdue?\"\n" +
      "- **App help:** \"How do I schedule a study session?\" or \"How do I enable reminders?\"\n" +
      "- **Notes summary:** Attach a `.txt`, `.md`, or `.pdf` file and ask me to summarise it.",
    actions: [{ label: "Open Study Planner", route: "planner" }, { label: "Open Revision Centre", route: "revision" }],
    source: "direct"
  };
}

async function callServerGemini(systemInstruction, historyRows, userMessage) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(config.GEMINI_MODEL)}:generateContent`;
  const contents = historyRows.slice(-12).map((m) => ({
    role: m.role === "user" ? "user" : "model",
    parts: [{ text: m.content }]
  }));
  contents.push({ role: "user", parts: [{ text: userMessage }] });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30000);
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": config.GEMINI_API_KEY
      },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: systemInstruction }] },
        contents,
        generationConfig: { temperature: 0.7, maxOutputTokens: 1200 }
      }),
      signal: controller.signal
    });
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData?.error?.message || `Gemini API HTTP ${res.status}`);
    }
    const data = await res.json();
    const text = (data?.candidates?.[0]?.content?.parts || [])
      .map((p) => p.text || "")
      .join("\n")
      .trim();
    if (!text) throw new Error("Gemini returned an empty response.");
    return text;
  } finally {
    clearTimeout(timer);
  }
}

async function handleLearningRoutes(req, res, pathname, urlObj) {
  const auth = getAuthenticatedUser(req);
  if (!auth) return false;
  const uid = auth.user.id;

  // ---------- REVISION NOTES ----------
  if (pathname === "/api/notes") {
    if (req.method === "GET") {
      const notes = db.prepare(`
        SELECT n.*, m.code AS module_code, m.name AS module_name, m.color AS module_color
        FROM notes n LEFT JOIN modules m ON m.id = n.module_id
        WHERE n.user_id = ? ORDER BY n.updated_at DESC
      `).all(uid);
      return sendJson(res, 200, { notes });
    }
    if (req.method === "POST") {
      const body = await readJsonBody(req);
      const title = String(body.title || "").trim().slice(0, 120);
      const content = String(body.content || "").trim().slice(0, 15000);
      const moduleId = body.moduleId || null;
      const topicStatus = ["mastered", "revising", "saved"].includes(body.topicStatus) ? body.topicStatus : "revising";
      if (title.length < 2) return sendJson(res, 400, { error: "Note title is required." });

      let attachmentName = "";
      let attachmentPath = "";
      if (body.attachment && body.attachment.name && body.attachment.base64) {
        const saved = saveBase64Upload(uid, body.attachment.name, body.attachment.base64, [".pdf", ".txt", ".md"]);
        attachmentName = saved.originalName;
        attachmentPath = saved.storedPath;
      }

      const id = makeId("not");
      const now = new Date().toISOString();
      db.prepare(`
        INSERT INTO notes (id, user_id, module_id, title, content, topic_status, attachment_name, attachment_path, is_sample, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
      `).run(id, uid, moduleId, title, content, topicStatus, attachmentName, attachmentPath, now, now);
      return sendJson(res, 201, { note: db.prepare("SELECT * FROM notes WHERE id = ?").get(id) });
    }
  }

  const noteMatch = pathname.match(/^\/api\/notes\/([^/]+)$/);
  if (noteMatch) {
    const id = noteMatch[1];
    const existing = db.prepare("SELECT * FROM notes WHERE id = ? AND user_id = ?").get(id, uid);
    if (!existing) return sendJson(res, 404, { error: "Note not found." });
    if (req.method === "PATCH") {
      const body = await readJsonBody(req);
      const title = body.title !== undefined ? String(body.title).trim().slice(0, 120) : existing.title;
      const content = body.content !== undefined ? String(body.content).trim().slice(0, 15000) : existing.content;
      const moduleId = body.moduleId !== undefined ? (body.moduleId || null) : existing.module_id;
      const topicStatus = ["mastered", "revising", "saved"].includes(body.topicStatus) ? body.topicStatus : existing.topic_status;
      db.prepare("UPDATE notes SET module_id = ?, title = ?, content = ?, topic_status = ?, updated_at = ? WHERE id = ? AND user_id = ?")
        .run(moduleId, title, content, topicStatus, new Date().toISOString(), id, uid);
      return sendJson(res, 200, { note: db.prepare("SELECT * FROM notes WHERE id = ?").get(id) });
    }
    if (req.method === "DELETE") {
      db.prepare("DELETE FROM notes WHERE id = ? AND user_id = ?").run(id, uid);
      return sendJson(res, 200, { ok: true });
    }
  }

  // ---------- FLASHCARDS ----------
  if (pathname === "/api/flashcards") {
    if (req.method === "GET") {
      const cards = db.prepare(`
        SELECT f.*, m.code AS module_code, m.name AS module_name, m.color AS module_color
        FROM flashcards f LEFT JOIN modules m ON m.id = f.module_id
        WHERE f.user_id = ? ORDER BY f.created_at DESC
      `).all(uid);
      return sendJson(res, 200, { flashcards: cards });
    }
    if (req.method === "POST") {
      const body = await readJsonBody(req);
      const front = String(body.front || "").trim().slice(0, 400);
      const back = String(body.back || "").trim().slice(0, 800);
      const moduleId = body.moduleId || null;
      if (!front || !back) return sendJson(res, 400, { error: "Both front (question) and back (answer) are required." });
      const id = makeId("crd");
      db.prepare("INSERT INTO flashcards (id, user_id, module_id, front, back, confidence, is_sample, created_at) VALUES (?, ?, ?, ?, ?, 'new', 0, ?)")
        .run(id, uid, moduleId, front, back, new Date().toISOString());
      return sendJson(res, 201, { flashcard: db.prepare("SELECT * FROM flashcards WHERE id = ?").get(id) });
    }
  }

  const cardMatch = pathname.match(/^\/api\/flashcards\/([^/]+)$/);
  if (cardMatch) {
    const id = cardMatch[1];
    const existing = db.prepare("SELECT * FROM flashcards WHERE id = ? AND user_id = ?").get(id, uid);
    if (!existing) return sendJson(res, 404, { error: "Flashcard not found." });
    if (req.method === "PATCH") {
      const body = await readJsonBody(req);
      const confidence = ["new", "learning", "mastered"].includes(body.confidence) ? body.confidence : existing.confidence;
      const front = body.front !== undefined ? String(body.front).trim().slice(0, 400) : existing.front;
      const back = body.back !== undefined ? String(body.back).trim().slice(0, 800) : existing.back;
      db.prepare("UPDATE flashcards SET front = ?, back = ?, confidence = ? WHERE id = ? AND user_id = ?")
        .run(front, back, confidence, id, uid);
      return sendJson(res, 200, { flashcard: db.prepare("SELECT * FROM flashcards WHERE id = ?").get(id) });
    }
    if (req.method === "DELETE") {
      db.prepare("DELETE FROM flashcards WHERE id = ? AND user_id = ?").run(id, uid);
      return sendJson(res, 200, { ok: true });
    }
  }

  // ---------- QUIZZES ----------
  if (pathname === "/api/quizzes") {
    if (req.method === "GET") {
      const rows = db.prepare(`
        SELECT q.*, m.code AS module_code, m.name AS module_name, m.color AS module_color
        FROM quizzes q LEFT JOIN modules m ON m.id = q.module_id
        WHERE q.user_id = ? ORDER BY q.created_at DESC
      `).all(uid);
      const quizzes = rows.map((r) => ({ ...r, questions: JSON.parse(r.questions_json || "[]") }));
      return sendJson(res, 200, { quizzes });
    }
    if (req.method === "POST") {
      const body = await readJsonBody(req);
      const title = String(body.title || "").trim().slice(0, 120);
      const moduleId = body.moduleId || null;
      const questions = Array.isArray(body.questions) ? body.questions : [];
      if (!title || !questions.length) return sendJson(res, 400, { error: "Quiz title and at least one question are required." });
      const id = makeId("quz");
      db.prepare("INSERT INTO quizzes (id, user_id, module_id, title, questions_json, is_sample, created_at) VALUES (?, ?, ?, ?, ?, 0, ?)")
        .run(id, uid, moduleId, title, JSON.stringify(questions.slice(0, 20)), new Date().toISOString());
      const row = db.prepare("SELECT * FROM quizzes WHERE id = ?").get(id);
      return sendJson(res, 201, { quiz: { ...row, questions: JSON.parse(row.questions_json) } });
    }
  }

  const quizAttemptMatch = pathname.match(/^\/api\/quizzes\/([^/]+)\/attempt$/);
  if (quizAttemptMatch && req.method === "POST") {
    const id = quizAttemptMatch[1];
    const row = db.prepare("SELECT * FROM quizzes WHERE id = ? AND user_id = ?").get(id, uid);
    if (!row) return sendJson(res, 404, { error: "Quiz not found." });
    const body = await readJsonBody(req);
    const pct = Math.max(0, Math.min(100, Math.round(Number(body.score) || 0)));
    db.prepare("UPDATE quizzes SET last_score = ?, attempts = attempts + 1 WHERE id = ? AND user_id = ?").run(pct, id, uid);
    return sendJson(res, 200, { ok: true, lastScore: pct, attempts: (row.attempts || 0) + 1 });
  }

  const quizDelMatch = pathname.match(/^\/api\/quizzes\/([^/]+)$/);
  if (quizDelMatch && req.method === "DELETE") {
    db.prepare("DELETE FROM quizzes WHERE id = ? AND user_id = ?").run(quizDelMatch[1], uid);
    return sendJson(res, 200, { ok: true });
  }

  // ---------- STUDYBOT AI ----------
  if (pathname === "/api/ai/history") {
    if (req.method === "GET") {
      const messages = db.prepare("SELECT * FROM chat_messages WHERE user_id = ? ORDER BY created_at ASC LIMIT 80").all(uid);
      return sendJson(res, 200, { messages, geminiConfigured: config.capabilities.geminiConfigured });
    }
    if (req.method === "DELETE") {
      db.prepare("DELETE FROM chat_messages WHERE user_id = ?").run(uid);
      return sendJson(res, 200, { ok: true });
    }
  }

  if (req.method === "POST" && pathname === "/api/ai/chat") {
    const body = await readJsonBody(req);
    const message = String(body.message || "").trim().slice(0, 4000);
    const level = ["beginner", "standard", "advanced"].includes(body.level) ? body.level : "standard";
    const mode = ["general", "study_plan", "quiz", "flashcards"].includes(body.mode) ? body.mode : "general";
    if (!message) return sendJson(res, 400, { error: "Please enter a message for StudyBot." });

    let docContext = "";
    if (body.document && body.document.name && body.document.base64) {
      const saved = saveBase64Upload(uid, body.document.name, body.document.base64, [".pdf", ".txt", ".md"]);
      const extracted = extractReadableTextFromBuffer(saved.buffer, saved.ext);
      docContext = extracted
        ? `\n\nAttached document (${saved.originalName}) content:\n${extracted}`
        : `\n\nAttached document (${saved.originalName}) was uploaded, but no plain text could be extracted (it may be a scanned/compressed PDF).`;
    }

    const nowUser = new Date().toISOString();
    db.prepare("INSERT INTO chat_messages (id, user_id, role, content, source, created_at) VALUES (?, ?, 'user', ?, 'user', ?)")
      .run(makeId("msg"), uid, message + (body.document?.name ? ` [Attached: ${body.document.name}]` : ""), nowUser);

    if (!config.capabilities.geminiConfigured) {
      const direct = await answerWithDirectEngine(message, uid, mode, level, docContext, body.document?.name || "");
      db.prepare("INSERT INTO chat_messages (id, user_id, role, content, source, created_at) VALUES (?, ?, 'bot', ?, ?, ?)")
        .run(makeId("msg"), uid, direct.reply, direct.source || "direct", new Date().toISOString());
      return sendJson(res, 200, {
        reply: direct.reply,
        actions: direct.actions || [],
        source: direct.source || "direct",
        geminiConfigured: false
      });
    }

    const modules = db.prepare("SELECT code, name FROM modules WHERE user_id = ?").all(uid);
    const tasks = db.prepare("SELECT title, type, due_date, priority, status FROM tasks WHERE user_id = ? ORDER BY due_date ASC LIMIT 25").all(uid);
    const sessions = db.prepare("SELECT topic, session_date, start_time, duration_mins, status FROM study_sessions WHERE user_id = ? ORDER BY session_date ASC LIMIT 20").all(uid);
    const history = db.prepare("SELECT role, content FROM chat_messages WHERE user_id = ? ORDER BY created_at DESC LIMIT 12").all(uid).reverse();

    const systemPrompt = [
      "You are StudyBot, the intelligent AI assistant inside StudyFlow (a smart university student study management platform).",
      "You provide two capabilities: (1) StudyFlow app support (modules, Study Planner, My Tasks, Focus Room, Revision Centre, Progress & Analytics, Notifications, Settings, Accessibility) and (2) general academic & general-knowledge AI tutoring.",
      `Explanation level requested: ${level}. Task mode: ${mode}.`,
      "Be clear, encouraging, accurate, and step-by-step. Use concise markdown bullets or numbered lists. Never invent official grades.",
      `Student: ${auth.user.fullName} (${auth.user.university || "University"}). Today: ${new Date().toISOString().slice(0, 10)}.`,
      `Modules: ${modules.map((m) => `${m.code} ${m.name}`).join(", ") || "None yet"}`,
      `Tasks: ${tasks.map((t) => `${t.title} [${t.type}, due ${t.due_date}, ${t.status}]`).join("; ") || "None"}`,
      `Study Sessions: ${sessions.map((s) => `${s.topic} (${s.session_date} ${s.start_time}, ${s.duration_mins}m, ${s.status})`).join("; ") || "None"}`
    ].join("\n");

    try {
      const reply = await callServerGemini(systemPrompt, history.slice(0, -1), message + docContext);
      db.prepare("INSERT INTO chat_messages (id, user_id, role, content, source, created_at) VALUES (?, ?, 'bot', ?, 'gemini', ?)")
        .run(makeId("msg"), uid, reply, new Date().toISOString());
      return sendJson(res, 200, { reply, actions: [], source: "gemini", geminiConfigured: true });
    } catch (err) {
      const direct = await answerWithDirectEngine(message, uid, mode, level, docContext, body.document?.name || "");
      db.prepare("INSERT INTO chat_messages (id, user_id, role, content, source, created_at) VALUES (?, ?, 'bot', ?, ?, ?)")
        .run(makeId("msg"), uid, direct.reply, direct.source || "direct", new Date().toISOString());
      return sendJson(res, 200, {
        reply: direct.reply,
        actions: direct.actions || [],
        source: direct.source || "direct",
        geminiConfigured: true,
        warning: err.message
      });
    }
  }

  // ---------- PROGRESS & ANALYTICS ----------
  if (req.method === "GET" && pathname === "/api/analytics") {
    const range = urlObj.searchParams.get("range") === "month" ? "month" : "week";
    const daysBack = range === "month" ? 30 : 7;
    const cutoff = new Date(Date.now() - daysBack * 86400000).toISOString();
    const todayStr = new Date().toISOString().slice(0, 10);

    const focusAll = db.prepare("SELECT * FROM focus_logs WHERE user_id = ?").all(uid);
    const focusRange = focusAll.filter((f) => f.completed_at >= cutoff);
    const focusToday = focusAll.filter((f) => f.mode === "focus" && f.completed_at.slice(0, 10) === todayStr);

    const totalFocusMins = focusAll.filter((f) => f.mode === "focus").reduce((a, b) => a + b.duration_mins, 0);
    const rangeFocusMins = focusRange.filter((f) => f.mode === "focus").reduce((a, b) => a + b.duration_mins, 0);
    const todayFocusMins = focusToday.reduce((a, b) => a + b.duration_mins, 0);
    const breaksTaken = focusRange.filter((f) => f.mode !== "focus").length;

    const sessions = db.prepare("SELECT * FROM study_sessions WHERE user_id = ?").all(uid);
    const completedSessions = sessions.filter((s) => s.status === "completed").length;
    const missedSessions = sessions.filter((s) => s.status === "missed").length;
    const scheduledSessions = sessions.filter((s) => s.status === "scheduled").length;

    const tasks = db.prepare("SELECT * FROM tasks WHERE user_id = ?").all(uid);
    const completedTasks = tasks.filter((t) => t.status === "completed").length;
    const upcomingDeadlines = tasks.filter((t) => t.status !== "completed" && t.due_date >= todayStr).length;
    const overdueTasks = tasks.filter((t) => t.status !== "completed" && t.due_date < todayStr).length;

    // Module-by-module study minutes (focus logs + completed study sessions)
    const modules = db.prepare("SELECT id, code, name, color, weekly_goal_mins FROM modules WHERE user_id = ?").all(uid);
    const byModule = modules.map((m) => {
      const fMins = focusRange.filter((f) => f.mode === "focus" && f.module_id === m.id).reduce((a, b) => a + b.duration_mins, 0);
      const sMins = sessions.filter((s) => s.status === "completed" && s.module_id === m.id && s.session_date >= cutoff.slice(0, 10)).reduce((a, b) => a + b.duration_mins, 0);
      return {
        id: m.id,
        code: m.code,
        name: m.name,
        color: m.color,
        minutes: fMins + sMins,
        goalMins: m.weekly_goal_mins
      };
    });

    // Daily consistency over last 7 days
    const daily = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(Date.now() - i * 86400000);
      const key = d.toISOString().slice(0, 10);
      const mins = focusAll.filter((f) => f.mode === "focus" && f.completed_at.slice(0, 10) === key).reduce((a, b) => a + b.duration_mins, 0);
      daily.push({ date: key, label: d.toLocaleDateString("en-US", { weekday: "short" }), minutes: mins });
    }
    const activeDays = daily.filter((d) => d.minutes > 0).length;

    return sendJson(res, 200, {
      range,
      summary: {
        totalStudyHours: Number(((totalFocusMins + sessions.filter((s) => s.status === "completed").reduce((a, b) => a + b.duration_mins, 0)) / 60).toFixed(1)),
        todayFocusMins,
        rangeFocusMins,
        completedFocusCount: focusRange.filter((f) => f.mode === "focus").length,
        breaksTaken,
        completedSessions,
        missedSessions,
        scheduledSessions,
        completedTasks,
        totalTasks: tasks.length,
        upcomingDeadlines,
        overdueTasks,
        activeDaysLast7: activeDays,
        dailyFocusGoal: auth.user.dailyFocusGoal,
        weeklyStudyGoal: auth.user.weeklyStudyGoal
      },
      byModule,
      daily
    });
  }

  // ---------- SUS USABILITY FEEDBACK ----------
  if (pathname === "/api/feedback") {
    if (req.method === "GET") {
      const rows = db.prepare("SELECT * FROM sus_feedback WHERE user_id = ? ORDER BY created_at DESC").all(uid);
      const responses = rows.map((r) => ({ ...r, answers: JSON.parse(r.answers_json || "[]") }));
      const count = responses.length;
      const average = count ? Number((responses.reduce((a, b) => a + b.score, 0) / count).toFixed(1)) : null;
      return sendJson(res, 200, { responses, count, average });
    }
    if (req.method === "POST") {
      const body = await readJsonBody(req);
      const answers = Array.isArray(body.answers) ? body.answers.map(Number) : [];
      if (answers.length !== 10 || answers.some((n) => !Number.isInteger(n) || n < 1 || n > 5)) {
        return sendJson(res, 400, { error: "Please answer all 10 SUS statements with values from 1 to 5." });
      }
      const score = calcSusScore(answers);
      const code = String(body.participantCode || "Anonymous").trim().slice(0, 40) || "Anonymous";
      const role = ["Student", "Lecturer", "Accessibility Tester", "Other"].includes(body.participantRole) ? body.participantRole : "Student";
      const comment = String(body.comment || "").trim().slice(0, 500);
      const id = makeId("sus");
      db.prepare(`
        INSERT INTO sus_feedback (id, user_id, participant_code, participant_role, answers_json, score, comment, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(id, uid, code, role, JSON.stringify(answers), score, comment, new Date().toISOString());
      return sendJson(res, 201, { id, score });
    }
    if (req.method === "DELETE") {
      db.prepare("DELETE FROM sus_feedback WHERE user_id = ?").run(uid);
      return sendJson(res, 200, { ok: true });
    }
  }

  return false;
}

module.exports = { handleLearningRoutes };
