"use strict";

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { DatabaseSync } = require("node:sqlite");
const config = require("./env");
const { hashPassword } = require("./auth");

fs.mkdirSync(config.DATA_DIR, { recursive: true });
fs.mkdirSync(config.UPLOADS_DIR, { recursive: true });

const dbPath = path.join(config.DATA_DIR, "studyflow.db");
const db = new DatabaseSync(dbPath);

db.exec("PRAGMA journal_mode = WAL;");
db.exec("PRAGMA foreign_keys = ON;");

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    full_name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    password_salt TEXT NOT NULL,
    university TEXT DEFAULT '',
    programme TEXT DEFAULT '',
    academic_year TEXT DEFAULT '',
    semester TEXT DEFAULT '',
    avatar_url TEXT DEFAULT '',
    daily_focus_goal INTEGER DEFAULT 60,
    weekly_study_goal INTEGER DEFAULT 600,
    email_verified INTEGER DEFAULT 0,
    onboarded INTEGER DEFAULT 0,
    preferences_json TEXT DEFAULT '{}',
    notif_prefs_json TEXT DEFAULT '{"inApp":true,"browser":false,"email":false,"reminderLeadMins":15}',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS auth_tokens (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    type TEXT NOT NULL,
    token_hash TEXT NOT NULL,
    code TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    used_at TEXT,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS modules (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    code TEXT NOT NULL,
    name TEXT NOT NULL,
    color TEXT DEFAULT '#7657E8',
    lecturer TEXT DEFAULT '',
    weekly_goal_mins INTEGER DEFAULT 180,
    is_sample INTEGER DEFAULT 0,
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS tasks (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    module_id TEXT,
    title TEXT NOT NULL,
    type TEXT DEFAULT 'assignment',
    description TEXT DEFAULT '',
    due_date TEXT NOT NULL,
    due_time TEXT DEFAULT '23:59',
    priority TEXT DEFAULT 'med',
    status TEXT DEFAULT 'not_started',
    attachment_name TEXT DEFAULT '',
    attachment_path TEXT DEFAULT '',
    is_sample INTEGER DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (module_id) REFERENCES modules(id) ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS study_sessions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    module_id TEXT,
    topic TEXT NOT NULL,
    session_date TEXT NOT NULL,
    start_time TEXT NOT NULL,
    duration_mins INTEGER DEFAULT 45,
    reminder_mins INTEGER DEFAULT 15,
    recurrence TEXT DEFAULT 'none',
    status TEXT DEFAULT 'scheduled',
    reminded_at TEXT,
    is_sample INTEGER DEFAULT 0,
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (module_id) REFERENCES modules(id) ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS focus_logs (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    module_id TEXT,
    task_id TEXT,
    topic TEXT DEFAULT '',
    mode TEXT DEFAULT 'focus',
    duration_mins INTEGER NOT NULL,
    completed_activity INTEGER DEFAULT 1,
    completed_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (module_id) REFERENCES modules(id) ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS notes (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    module_id TEXT,
    title TEXT NOT NULL,
    content TEXT DEFAULT '',
    topic_status TEXT DEFAULT 'revising',
    attachment_name TEXT DEFAULT '',
    attachment_path TEXT DEFAULT '',
    is_sample INTEGER DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (module_id) REFERENCES modules(id) ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS flashcards (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    module_id TEXT,
    front TEXT NOT NULL,
    back TEXT NOT NULL,
    confidence TEXT DEFAULT 'new',
    is_sample INTEGER DEFAULT 0,
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (module_id) REFERENCES modules(id) ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS quizzes (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    module_id TEXT,
    title TEXT NOT NULL,
    questions_json TEXT NOT NULL,
    last_score INTEGER,
    attempts INTEGER DEFAULT 0,
    is_sample INTEGER DEFAULT 0,
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (module_id) REFERENCES modules(id) ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS chat_messages (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    role TEXT NOT NULL,
    content TEXT NOT NULL,
    source TEXT DEFAULT 'offline',
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS notifications (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    kind TEXT DEFAULT 'info',
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    link_route TEXT DEFAULT 'dashboard',
    is_read INTEGER DEFAULT 0,
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS sus_feedback (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    participant_code TEXT DEFAULT 'Anonymous',
    participant_role TEXT DEFAULT 'Student',
    answers_json TEXT NOT NULL,
    score REAL NOT NULL,
    comment TEXT DEFAULT '',
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );
`);

function makeId(prefix = "id") {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, "").slice(0, 14)}`;
}

function isoDateOffset(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function seedDemoStudent() {
  const existing = db.prepare("SELECT id FROM users WHERE email = ?").get("student@studyflow.edu");
  if (existing) return;

  const now = new Date().toISOString();
  const userId = "usr_demo_student";
  const { salt, hash } = hashPassword("study123");

  db.prepare(`
    INSERT INTO users (
      id, full_name, email, password_hash, password_salt, university, programme,
      academic_year, semester, daily_focus_goal, weekly_study_goal,
      email_verified, onboarded, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1, ?)
  `).run(
    userId, "Demo Student", "student@studyflow.edu", hash, salt,
    "StudyFlow Demo University", "BSc Computer Science", "Year 2", "Semester 1",
    60, 600, now
  );

  const mods = [
    { id: "mod_demo_hci", code: "CS204", name: "Human Computer Interaction", color: "#7657E8", lecturer: "Dr. Mensah", goal: 180 },
    { id: "mod_demo_dsa", code: "CS201", name: "Data Structures & Algorithms", color: "#438BFF", lecturer: "Prof. Boateng", goal: 240 },
    { id: "mod_demo_web", code: "CS210", name: "Web Design & Development", color: "#32C5D2", lecturer: "Ms. Osei", goal: 150 },
    { id: "mod_demo_sta", code: "ST202", name: "Applied Statistics", color: "#FF6B81", lecturer: "Dr. Owusu", goal: 150 }
  ];

  const insMod = db.prepare(`
    INSERT INTO modules (id, user_id, code, name, color, lecturer, weekly_goal_mins, is_sample, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)
  `);
  for (const m of mods) {
    insMod.run(m.id, userId, m.code, m.name, m.color, m.lecturer, m.goal, now);
  }

  const insTask = db.prepare(`
    INSERT INTO tasks (id, user_id, module_id, title, type, description, due_date, due_time, priority, status, is_sample, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
  `);
  insTask.run(makeId("tsk"), userId, "mod_demo_hci", "HCI Usability Evaluation Report (Sample)", "project", "Compile SUS scores from 5 student participants and summarise Nielsen heuristics.", isoDateOffset(4), "17:00", "high", "in_progress", now, now);
  insTask.run(makeId("tsk"), userId, "mod_demo_dsa", "Stacks & Queues Lab Assignment (Sample)", "assignment", "Implement balanced parentheses checker and circular queue.", isoDateOffset(2), "23:59", "high", "not_started", now, now);
  insTask.run(makeId("tsk"), userId, "mod_demo_sta", "Probability Distributions Quiz (Sample)", "quiz", "Covers Binomial, Poisson, and Normal distributions.", isoDateOffset(1), "14:00", "med", "not_started", now, now);
  insTask.run(makeId("tsk"), userId, "mod_demo_web", "Responsive CSS Grid Portfolio (Sample)", "assignment", "Build a mobile-first accessible layout.", isoDateOffset(-1), "23:59", "med", "not_started", now, now);

  const insSess = db.prepare(`
    INSERT INTO study_sessions (id, user_id, module_id, topic, session_date, start_time, duration_mins, reminder_mins, recurrence, status, is_sample, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
  `);
  insSess.run(makeId("ses"), userId, "mod_demo_dsa", "Revise Binary Trees & Recursion (Sample)", isoDateOffset(0), "18:00", 45, 15, "weekly", "scheduled", now);
  insSess.run(makeId("ses"), userId, "mod_demo_hci", "Review WCAG 2.2 AA Guidelines (Sample)", isoDateOffset(1), "10:00", 60, 15, "none", "scheduled", now);
  insSess.run(makeId("ses"), userId, "mod_demo_sta", "Practice Normal Distribution Problems (Sample)", isoDateOffset(-1), "16:00", 30, 10, "none", "completed", now);

  const insFocus = db.prepare(`
    INSERT INTO focus_logs (id, user_id, module_id, topic, mode, duration_mins, completed_activity, completed_at)
    VALUES (?, ?, ?, ?, 'focus', ?, 1, ?)
  `);
  insFocus.run(makeId("foc"), userId, "mod_demo_hci", "Heuristic evaluation notes", 25, new Date(Date.now() - 86400000).toISOString());
  insFocus.run(makeId("foc"), userId, "mod_demo_dsa", "Linked list traversal", 45, new Date(Date.now() - 172800000).toISOString());

  db.prepare(`
    INSERT INTO notes (id, user_id, module_id, title, content, topic_status, is_sample, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, 'revising', 1, ?, ?)
  `).run(
    makeId("not"), userId, "mod_demo_hci", "Nielsen's 10 Usability Heuristics (Sample)",
    "1. Visibility of system status\n2. Match between system and the real world\n3. User control and freedom\n4. Consistency and standards\n5. Error prevention\n6. Recognition rather than recall\n7. Flexibility and efficiency of use\n8. Aesthetic and minimalist design\n9. Help users recognize, diagnose, and recover from errors\n10. Help and documentation",
    now, now
  );

  const insCard = db.prepare(`
    INSERT INTO flashcards (id, user_id, module_id, front, back, confidence, is_sample, created_at)
    VALUES (?, ?, ?, ?, ?, ?, 1, ?)
  `);
  insCard.run(makeId("crd"), userId, "mod_demo_hci", "What is the benchmark average SUS score?", "68 out of 100 (Brooke, 1996; Sauro & Lewis, 2016).", "mastered", now);
  insCard.run(makeId("crd"), userId, "mod_demo_dsa", "What is the time complexity of binary search on a sorted array?", "O(log n) in worst and average cases.", "learning", now);

  db.prepare(`
    INSERT INTO quizzes (id, user_id, module_id, title, questions_json, is_sample, created_at)
    VALUES (?, ?, ?, ?, ?, 1, ?)
  `).run(
    makeId("quz"), userId, "mod_demo_hci", "HCI & Accessibility Quick Check (Sample)",
    JSON.stringify([
      {
        q: "Which WCAG 2.2 principle requires content to be operable via keyboard?",
        options: ["Perceivable", "Operable", "Understandable", "Robust"],
        answer: 1
      },
      {
        q: "What is the minimum recommended target size for accessible touch controls?",
        options: ["16x16 px", "24x24 px minimum (44x44 px optimal)", "10x10 px", "80x80 px"],
        answer: 1
      }
    ]),
    now
  );

  db.prepare(`
    INSERT INTO notifications (id, user_id, kind, title, body, link_route, is_read, created_at)
    VALUES (?, ?, 'reminder', ?, ?, 'planner', 0, ?)
  `).run(
    makeId("ntf"), userId,
    "Welcome to StudyFlow (Sample)",
    "Your sample modules, study sessions, and deadlines are ready. Explore the Study Planner or start a Focus Room session!",
    now
  );
}

seedDemoStudent();

module.exports = { db, makeId };
