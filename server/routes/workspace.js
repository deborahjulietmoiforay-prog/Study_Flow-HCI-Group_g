"use strict";

const { db, makeId } = require("../db");
const { sendJson, readJsonBody, getAuthenticatedUser, saveBase64Upload } = require("../http-helpers");

const TASK_TYPES = new Set(["assignment", "test", "quiz", "project", "exam"]);
const TASK_STATUSES = new Set(["not_started", "in_progress", "completed"]);
const PRIORITIES = new Set(["high", "med", "low"]);
const RECURRENCES = new Set(["none", "daily", "weekly"]);
const SESSION_STATUSES = new Set(["scheduled", "completed", "missed", "cancelled"]);

function addDays(dateStr, days) {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + days);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
}

async function handleWorkspaceRoutes(req, res, pathname) {
  const auth = getAuthenticatedUser(req);
  if (!auth) return false;
  const uid = auth.user.id;

  // ---------- MODULES ----------
  if (pathname === "/api/modules") {
    if (req.method === "GET") {
      const rows = db.prepare("SELECT * FROM modules WHERE user_id = ? ORDER BY created_at DESC").all(uid);
      return sendJson(res, 200, { modules: rows });
    }
    if (req.method === "POST") {
      const body = await readJsonBody(req);
      const code = String(body.code || "").trim().toUpperCase().slice(0, 20);
      const name = String(body.name || "").trim().slice(0, 80);
      const color = /^#[0-9a-fA-F]{6}$/.test(String(body.color || "")) ? body.color : "#7657E8";
      const lecturer = String(body.lecturer || "").trim().slice(0, 80);
      const weeklyGoalMins = Math.max(15, Math.min(2400, Number(body.weeklyGoalMins) || 180));
      if (!code || name.length < 2) return sendJson(res, 400, { error: "Module code and name are required." });

      const id = makeId("mod");
      const now = new Date().toISOString();
      db.prepare(`
        INSERT INTO modules (id, user_id, code, name, color, lecturer, weekly_goal_mins, is_sample, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)
      `).run(id, uid, code, name, color, lecturer, weeklyGoalMins, now);
      return sendJson(res, 201, { module: db.prepare("SELECT * FROM modules WHERE id = ?").get(id) });
    }
  }

  const modMatch = pathname.match(/^\/api\/modules\/([^/]+)$/);
  if (modMatch) {
    const id = modMatch[1];
    const existing = db.prepare("SELECT * FROM modules WHERE id = ? AND user_id = ?").get(id, uid);
    if (!existing) return sendJson(res, 404, { error: "Module not found." });

    if (req.method === "PATCH") {
      const body = await readJsonBody(req);
      const code = body.code !== undefined ? String(body.code).trim().toUpperCase().slice(0, 20) : existing.code;
      const name = body.name !== undefined ? String(body.name).trim().slice(0, 80) : existing.name;
      const color = /^#[0-9a-fA-F]{6}$/.test(String(body.color || "")) ? body.color : existing.color;
      const lecturer = body.lecturer !== undefined ? String(body.lecturer).trim().slice(0, 80) : existing.lecturer;
      const weeklyGoalMins = body.weeklyGoalMins !== undefined ? Math.max(15, Math.min(2400, Number(body.weeklyGoalMins) || 180)) : existing.weekly_goal_mins;
      if (!code || name.length < 2) return sendJson(res, 400, { error: "Module code and name are required." });
      db.prepare("UPDATE modules SET code = ?, name = ?, color = ?, lecturer = ?, weekly_goal_mins = ? WHERE id = ? AND user_id = ?")
        .run(code, name, color, lecturer, weeklyGoalMins, id, uid);
      return sendJson(res, 200, { module: db.prepare("SELECT * FROM modules WHERE id = ?").get(id) });
    }
    if (req.method === "DELETE") {
      db.prepare("DELETE FROM modules WHERE id = ? AND user_id = ?").run(id, uid);
      return sendJson(res, 200, { ok: true, deleted: existing });
    }
  }

  // ---------- ACADEMIC TASKS & DEADLINES ----------
  if (pathname === "/api/tasks") {
    if (req.method === "GET") {
      const rows = db.prepare(`
        SELECT t.*, m.code AS module_code, m.name AS module_name, m.color AS module_color
        FROM tasks t
        LEFT JOIN modules m ON m.id = t.module_id
        WHERE t.user_id = ?
        ORDER BY t.due_date ASC, t.due_time ASC
      `).all(uid);
      return sendJson(res, 200, { tasks: rows });
    }
    if (req.method === "POST") {
      const body = await readJsonBody(req);
      const title = String(body.title || "").trim().slice(0, 120);
      const type = TASK_TYPES.has(body.type) ? body.type : "assignment";
      const description = String(body.description || "").trim().slice(0, 1500);
      const dueDate = /^\d{4}-\d{2}-\d{2}$/.test(String(body.dueDate || "")) ? body.dueDate : "";
      const dueTime = /^\d{2}:\d{2}$/.test(String(body.dueTime || "")) ? body.dueTime : "23:59";
      const priority = PRIORITIES.has(body.priority) ? body.priority : "med";
      const status = TASK_STATUSES.has(body.status) ? body.status : "not_started";
      const moduleId = body.moduleId || null;
      if (title.length < 2) return sendJson(res, 400, { error: "Task title must be at least 2 characters." });
      if (!dueDate) return sendJson(res, 400, { error: "Please select a valid due date." });

      let attachmentName = "";
      let attachmentPath = "";
      if (body.attachment && body.attachment.name && body.attachment.base64) {
        const saved = saveBase64Upload(uid, body.attachment.name, body.attachment.base64);
        attachmentName = saved.originalName;
        attachmentPath = saved.storedPath;
      }

      const id = makeId("tsk");
      const now = new Date().toISOString();
      db.prepare(`
        INSERT INTO tasks (id, user_id, module_id, title, type, description, due_date, due_time, priority, status, attachment_name, attachment_path, is_sample, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
      `).run(id, uid, moduleId, title, type, description, dueDate, dueTime, priority, status, attachmentName, attachmentPath, now, now);

      const created = db.prepare(`
        SELECT t.*, m.code AS module_code, m.name AS module_name, m.color AS module_color
        FROM tasks t LEFT JOIN modules m ON m.id = t.module_id WHERE t.id = ?
      `).get(id);
      return sendJson(res, 201, { task: created });
    }
  }

  const taskMatch = pathname.match(/^\/api\/tasks\/([^/]+)$/);
  if (taskMatch) {
    const id = taskMatch[1];
    const existing = db.prepare("SELECT * FROM tasks WHERE id = ? AND user_id = ?").get(id, uid);
    if (!existing) return sendJson(res, 404, { error: "Task not found." });

    if (req.method === "PATCH") {
      const body = await readJsonBody(req);
      const title = body.title !== undefined ? String(body.title).trim().slice(0, 120) : existing.title;
      const type = TASK_TYPES.has(body.type) ? body.type : existing.type;
      const description = body.description !== undefined ? String(body.description).trim().slice(0, 1500) : existing.description;
      const dueDate = /^\d{4}-\d{2}-\d{2}$/.test(String(body.dueDate || "")) ? body.dueDate : existing.due_date;
      const dueTime = /^\d{2}:\d{2}$/.test(String(body.dueTime || "")) ? body.dueTime : existing.due_time;
      const priority = PRIORITIES.has(body.priority) ? body.priority : existing.priority;
      const status = TASK_STATUSES.has(body.status) ? body.status : existing.status;
      const moduleId = body.moduleId !== undefined ? (body.moduleId || null) : existing.module_id;

      let attachmentName = existing.attachment_name;
      let attachmentPath = existing.attachment_path;
      if (body.attachment && body.attachment.name && body.attachment.base64) {
        const saved = saveBase64Upload(uid, body.attachment.name, body.attachment.base64);
        attachmentName = saved.originalName;
        attachmentPath = saved.storedPath;
      }

      db.prepare(`
        UPDATE tasks SET module_id = ?, title = ?, type = ?, description = ?, due_date = ?, due_time = ?,
          priority = ?, status = ?, attachment_name = ?, attachment_path = ?, updated_at = ?
        WHERE id = ? AND user_id = ?
      `).run(moduleId, title, type, description, dueDate, dueTime, priority, status, attachmentName, attachmentPath, new Date().toISOString(), id, uid);

      const updated = db.prepare(`
        SELECT t.*, m.code AS module_code, m.name AS module_name, m.color AS module_color
        FROM tasks t LEFT JOIN modules m ON m.id = t.module_id WHERE t.id = ?
      `).get(id);
      return sendJson(res, 200, { task: updated });
    }
    if (req.method === "DELETE") {
      db.prepare("DELETE FROM tasks WHERE id = ? AND user_id = ?").run(id, uid);
      return sendJson(res, 200, { ok: true, deleted: existing });
    }
  }

  // ---------- STUDY SESSIONS (SMART STUDY PLANNER) ----------
  if (pathname === "/api/sessions") {
    if (req.method === "GET") {
      const rows = db.prepare(`
        SELECT s.*, m.code AS module_code, m.name AS module_name, m.color AS module_color
        FROM study_sessions s
        LEFT JOIN modules m ON m.id = s.module_id
        WHERE s.user_id = ?
        ORDER BY s.session_date ASC, s.start_time ASC
      `).all(uid);
      return sendJson(res, 200, { sessions: rows });
    }
    if (req.method === "POST") {
      const body = await readJsonBody(req);
      const topic = String(body.topic || "").trim().slice(0, 140);
      const sessionDate = /^\d{4}-\d{2}-\d{2}$/.test(String(body.sessionDate || "")) ? body.sessionDate : "";
      const startTime = /^\d{2}:\d{2}$/.test(String(body.startTime || "")) ? body.startTime : "";
      const durationMins = Math.max(10, Math.min(240, Number(body.durationMins) || 45));
      const reminderMins = Math.max(0, Math.min(1440, Number(body.reminderMins ?? 15)));
      const recurrence = RECURRENCES.has(body.recurrence) ? body.recurrence : "none";
      const moduleId = body.moduleId || null;

      if (topic.length < 2) return sendJson(res, 400, { error: "Please enter the topic you intend to study." });
      if (!sessionDate || !startTime) return sendJson(res, 400, { error: "Please choose both date and start time." });

      const now = new Date().toISOString();
      const createdIds = [];
      const repeatCount = recurrence === "daily" ? 5 : recurrence === "weekly" ? 4 : 1;
      const stepDays = recurrence === "daily" ? 1 : recurrence === "weekly" ? 7 : 0;

      const ins = db.prepare(`
        INSERT INTO study_sessions (id, user_id, module_id, topic, session_date, start_time, duration_mins, reminder_mins, recurrence, status, is_sample, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'scheduled', 0, ?)
      `);

      for (let i = 0; i < repeatCount; i++) {
        const id = makeId("ses");
        ins.run(id, uid, moduleId, topic, addDays(sessionDate, i * stepDays), startTime, durationMins, reminderMins, recurrence, now);
        createdIds.push(id);
      }

      const sessions = db.prepare(`
        SELECT s.*, m.code AS module_code, m.name AS module_name, m.color AS module_color
        FROM study_sessions s LEFT JOIN modules m ON m.id = s.module_id
        WHERE s.id IN (${createdIds.map(() => "?").join(",")})
      `).all(...createdIds);

      return sendJson(res, 201, { sessions, count: sessions.length });
    }
  }

  const sessMatch = pathname.match(/^\/api\/sessions\/([^/]+)$/);
  if (sessMatch) {
    const id = sessMatch[1];
    const existing = db.prepare("SELECT * FROM study_sessions WHERE id = ? AND user_id = ?").get(id, uid);
    if (!existing) return sendJson(res, 404, { error: "Study session not found." });

    if (req.method === "PATCH") {
      const body = await readJsonBody(req);
      const topic = body.topic !== undefined ? String(body.topic).trim().slice(0, 140) : existing.topic;
      const sessionDate = /^\d{4}-\d{2}-\d{2}$/.test(String(body.sessionDate || "")) ? body.sessionDate : existing.session_date;
      const startTime = /^\d{2}:\d{2}$/.test(String(body.startTime || "")) ? body.startTime : existing.start_time;
      const durationMins = body.durationMins !== undefined ? Math.max(10, Math.min(240, Number(body.durationMins) || 45)) : existing.duration_mins;
      const reminderMins = body.reminderMins !== undefined ? Math.max(0, Math.min(1440, Number(body.reminderMins))) : existing.reminder_mins;
      const recurrence = RECURRENCES.has(body.recurrence) ? body.recurrence : existing.recurrence;
      const status = SESSION_STATUSES.has(body.status) ? body.status : existing.status;
      const moduleId = body.moduleId !== undefined ? (body.moduleId || null) : existing.module_id;

      db.prepare(`
        UPDATE study_sessions SET module_id = ?, topic = ?, session_date = ?, start_time = ?,
          duration_mins = ?, reminder_mins = ?, recurrence = ?, status = ?
        WHERE id = ? AND user_id = ?
      `).run(moduleId, topic, sessionDate, startTime, durationMins, reminderMins, recurrence, status, id, uid);

      const updated = db.prepare(`
        SELECT s.*, m.code AS module_code, m.name AS module_name, m.color AS module_color
        FROM study_sessions s LEFT JOIN modules m ON m.id = s.module_id WHERE s.id = ?
      `).get(id);
      return sendJson(res, 200, { session: updated });
    }
    if (req.method === "DELETE") {
      db.prepare("DELETE FROM study_sessions WHERE id = ? AND user_id = ?").run(id, uid);
      return sendJson(res, 200, { ok: true, deleted: existing });
    }
  }

  // ---------- FOCUS LOGS ----------
  if (pathname === "/api/focus") {
    if (req.method === "GET") {
      const logs = db.prepare(`
        SELECT f.*, m.code AS module_code, m.name AS module_name, m.color AS module_color
        FROM focus_logs f LEFT JOIN modules m ON m.id = f.module_id
        WHERE f.user_id = ? ORDER BY f.completed_at DESC LIMIT 100
      `).all(uid);
      return sendJson(res, 200, { logs });
    }
    if (req.method === "POST") {
      const body = await readJsonBody(req);
      const mode = ["focus", "short", "long"].includes(body.mode) ? body.mode : "focus";
      const durationMins = Math.max(1, Math.min(180, Math.round(Number(body.durationMins) || 25)));
      const completedActivity = body.completedActivity ? 1 : 0;
      const moduleId = body.moduleId || null;
      const taskId = body.taskId || null;
      const topic = String(body.topic || "").trim().slice(0, 120);
      const id = makeId("foc");
      const now = new Date().toISOString();
      db.prepare(`
        INSERT INTO focus_logs (id, user_id, module_id, task_id, topic, mode, duration_mins, completed_activity, completed_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(id, uid, moduleId, taskId, topic, mode, durationMins, completedActivity, now);
      return sendJson(res, 201, { log: db.prepare("SELECT * FROM focus_logs WHERE id = ?").get(id) });
    }
  }

  // ---------- NOTIFICATIONS ----------
  if (pathname === "/api/notifications") {
    if (req.method === "GET") {
      const list = db.prepare("SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 60").all(uid);
      return sendJson(res, 200, { notifications: list });
    }
    if (req.method === "DELETE") {
      db.prepare("DELETE FROM notifications WHERE user_id = ?").run(uid);
      return sendJson(res, 200, { ok: true });
    }
  }

  if (req.method === "POST" && pathname === "/api/notifications/read-all") {
    db.prepare("UPDATE notifications SET is_read = 1 WHERE user_id = ?").run(uid);
    return sendJson(res, 200, { ok: true });
  }

  if (req.method === "POST" && pathname === "/api/notifications/check-reminders") {
    // Evaluates upcoming sessions, missed sessions, and tomorrow's deadlines in user's local timezone offset
    const body = await readJsonBody(req);
    const nowLocal = new Date();
    const todayStr = `${nowLocal.getFullYear()}-${String(nowLocal.getMonth() + 1).padStart(2, "0")}-${String(nowLocal.getDate()).padStart(2, "0")}`;
    const tomorrowStr = addDays(todayStr, 1);
    const created = [];

    // 1. Check scheduled study sessions
    const sessions = db.prepare(`
      SELECT s.*, m.name AS module_name FROM study_sessions s
      LEFT JOIN modules m ON m.id = s.module_id
      WHERE s.user_id = ? AND s.status = 'scheduled'
    `).all(uid);

    for (const s of sessions) {
      const sessDt = new Date(`${s.session_date}T${s.start_time}:00`);
      const diffMins = (sessDt.getTime() - nowLocal.getTime()) / 60000;
      const label = s.module_name ? `${s.module_name}: ${s.topic}` : s.topic;

      if (diffMins < -s.duration_mins) {
        // Missed session
        db.prepare("UPDATE study_sessions SET status = 'missed' WHERE id = ?").run(s.id);
        const nid = makeId("ntf");
        const nTitle = "Missed study session";
        const nBody = `You missed your planned study session "${label}" (${s.session_date} at ${s.start_time}). You can reschedule it in the Study Planner.`;
        db.prepare("INSERT INTO notifications (id, user_id, kind, title, body, link_route, is_read, created_at) VALUES (?, ?, 'missed', ?, ?, 'planner', 0, ?)")
          .run(nid, uid, nTitle, nBody, new Date().toISOString());
        created.push({ id: nid, title: nTitle, body: nBody, kind: "missed" });
      } else if (diffMins <= (s.reminder_mins || 15) && diffMins >= -5 && !s.reminded_at) {
        db.prepare("UPDATE study_sessions SET reminded_at = ? WHERE id = ?").run(new Date().toISOString(), s.id);
        const nid = makeId("ntf");
        const nTitle = diffMins <= 1 ? "Time to study!" : `Study session in ${Math.max(1, Math.round(diffMins))} min`;
        const nBody = diffMins <= 1
          ? `It is time to study ${label}. Open the Focus Room to begin.`
          : `Your ${label} study session starts at ${s.start_time}.`;
        db.prepare("INSERT INTO notifications (id, user_id, kind, title, body, link_route, is_read, created_at) VALUES (?, ?, 'reminder', ?, ?, 'focus', 0, ?)")
          .run(nid, uid, nTitle, nBody, new Date().toISOString());
        created.push({ id: nid, title: nTitle, body: nBody, kind: "reminder" });
      }
    }

    // 2. Check tasks due tomorrow (once per day)
    const dueTomorrow = db.prepare(`
      SELECT t.*, m.name AS module_name FROM tasks t
      LEFT JOIN modules m ON m.id = t.module_id
      WHERE t.user_id = ? AND t.status != 'completed' AND t.due_date = ?
    `).all(uid, tomorrowStr);

    for (const t of dueTomorrow) {
      const title = `Due tomorrow: ${t.title}`;
      const dup = db.prepare("SELECT id FROM notifications WHERE user_id = ? AND title = ? AND created_at LIKE ?").get(uid, title, `${todayStr}%`);
      if (!dup) {
        const nid = makeId("ntf");
        const nBody = `Your ${t.module_name || "academic"} ${t.type} "${t.title}" is due tomorrow at ${t.due_time}.`;
        db.prepare("INSERT INTO notifications (id, user_id, kind, title, body, link_route, is_read, created_at) VALUES (?, ?, 'deadline', ?, ?, 'tasks', 0, ?)")
          .run(nid, uid, title, nBody, new Date().toISOString());
        created.push({ id: nid, title, body: nBody, kind: "deadline" });
      }
    }

    return sendJson(res, 200, { created, checkedAt: new Date().toISOString(), tzOffset: body.tzOffset || 0 });
  }

  const notifMatch = pathname.match(/^\/api\/notifications\/([^/]+)$/);
  if (notifMatch) {
    const id = notifMatch[1];
    if (req.method === "PATCH") {
      db.prepare("UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?").run(id, uid);
      return sendJson(res, 200, { ok: true });
    }
    if (req.method === "DELETE") {
      db.prepare("DELETE FROM notifications WHERE id = ? AND user_id = ?").run(id, uid);
      return sendJson(res, 200, { ok: true });
    }
  }

  return false;
}

module.exports = { handleWorkspaceRoutes };
