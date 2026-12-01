"use strict";

const config = require("../env");
const { db, makeId } = require("../db");
const {
  hashPassword,
  verifyPassword,
  hashToken,
  generateToken,
  generateSixDigitCode,
  buildSessionCookie,
  buildClearSessionCookie,
  checkRateLimit,
  sanitizeUser
} = require("../auth");
const { sendJson, readJsonBody, getAuthenticatedUser } = require("../http-helpers");

function createSessionForUser(userId, remember) {
  const rawToken = generateToken();
  const tokenHash = hashToken(rawToken);
  const ttlMs = remember ? 30 * 86400000 : 12 * 3600000;
  const now = new Date().toISOString();
  const expiresAt = new Date(Date.now() + ttlMs).toISOString();
  db.prepare("INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)")
    .run(tokenHash, userId, expiresAt, now);
  return { rawToken, cookie: buildSessionCookie(rawToken, remember) };
}

function issueAuthCode(userId, type) {
  const code = generateSixDigitCode();
  const tokenHash = hashToken(`${type}:${userId}:${code}`);
  const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();
  db.prepare("DELETE FROM auth_tokens WHERE user_id = ? AND type = ? AND used_at IS NULL").run(userId, type);
  db.prepare("INSERT INTO auth_tokens (id, user_id, type, token_hash, code, expires_at) VALUES (?, ?, ?, ?, ?, ?)")
    .run(makeId("tok"), userId, type, tokenHash, code, expiresAt);
  return code;
}

async function handleAuthRoutes(req, res, pathname) {
  const ip = req.socket.remoteAddress || "local";

  if (req.method === "GET" && pathname === "/api/capabilities") {
    return sendJson(res, 200, {
      capabilities: config.capabilities,
      nodeEnv: config.NODE_ENV
    });
  }

  if (req.method === "GET" && pathname === "/api/auth/me") {
    const auth = getAuthenticatedUser(req);
    if (!auth) return sendJson(res, 200, { authenticated: false, user: null, capabilities: config.capabilities });
    return sendJson(res, 200, { authenticated: true, user: auth.user, capabilities: config.capabilities });
  }

  if (req.method === "POST" && pathname === "/api/auth/register") {
    if (!checkRateLimit(`reg:${ip}`, 15)) {
      return sendJson(res, 429, { error: "Too many registration attempts. Please try again later." });
    }
    const body = await readJsonBody(req);
    const fullName = String(body.fullName || "").trim();
    const email = String(body.email || "").trim().toLowerCase();
    const university = String(body.university || "").trim();
    const password = String(body.password || "");
    const confirmPassword = String(body.confirmPassword || "");
    const agreedTerms = Boolean(body.agreedTerms);

    if (fullName.length < 2) return sendJson(res, 400, { error: "Full name must be at least 2 characters." });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return sendJson(res, 400, { error: "Please enter a valid email address." });
    if (university.length < 2) return sendJson(res, 400, { error: "Please enter your university or college name." });
    if (password.length < 8) return sendJson(res, 400, { error: "Password must be at least 8 characters long." });
    if (password !== confirmPassword) return sendJson(res, 400, { error: "Passwords do not match." });
    if (!agreedTerms) return sendJson(res, 400, { error: "You must agree to the Terms and Privacy Policy." });

    const exists = db.prepare("SELECT id FROM users WHERE email = ?").get(email);
    if (exists) return sendJson(res, 409, { error: "An account with this email already exists. Please log in instead." });

    const { salt, hash } = hashPassword(password);
    const userId = makeId("usr");
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO users (id, full_name, email, password_hash, password_salt, university, email_verified, onboarded, created_at)
      VALUES (?, ?, ?, ?, ?, ?, 0, 0, ?)
    `).run(userId, fullName, email, hash, salt, university, now);

    const code = issueAuthCode(userId, "verify_email");
    const { cookie } = createSessionForUser(userId, true);
    const row = db.prepare("SELECT * FROM users WHERE id = ?").get(userId);

    return sendJson(
      res,
      201,
      {
        user: sanitizeUser(row),
        emailSent: config.capabilities.smtpConfigured,
        notice: config.capabilities.smtpConfigured
          ? "Verification code sent to your email."
          : "SMTP email delivery is not configured in .env. Use the local development verification code shown below to verify your email.",
        devVerificationCode: config.capabilities.smtpConfigured ? undefined : code
      },
      { "Set-Cookie": cookie }
    );
  }

  if (req.method === "POST" && pathname === "/api/auth/verify-email") {
    const auth = getAuthenticatedUser(req);
    if (!auth) return sendJson(res, 401, { error: "Please sign in first." });
    const body = await readJsonBody(req);
    const code = String(body.code || "").trim();
    if (!/^\d{6}$/.test(code)) return sendJson(res, 400, { error: "Please enter the 6-digit verification code." });

    const tok = db.prepare(`
      SELECT * FROM auth_tokens
      WHERE user_id = ? AND type = 'verify_email' AND code = ? AND used_at IS NULL
      ORDER BY expires_at DESC LIMIT 1
    `).get(auth.user.id, code);

    if (!tok || new Date(tok.expires_at).getTime() < Date.now()) {
      return sendJson(res, 400, { error: "Invalid or expired verification code." });
    }
    const now = new Date().toISOString();
    db.prepare("UPDATE auth_tokens SET used_at = ? WHERE id = ?").run(now, tok.id);
    db.prepare("UPDATE users SET email_verified = 1 WHERE id = ?").run(auth.user.id);
    const row = db.prepare("SELECT * FROM users WHERE id = ?").get(auth.user.id);
    return sendJson(res, 200, { verified: true, user: sanitizeUser(row) });
  }

  if (req.method === "POST" && pathname === "/api/auth/resend-verification") {
    const auth = getAuthenticatedUser(req);
    if (!auth) return sendJson(res, 401, { error: "Please sign in first." });
    const code = issueAuthCode(auth.user.id, "verify_email");
    return sendJson(res, 200, {
      emailSent: config.capabilities.smtpConfigured,
      notice: config.capabilities.smtpConfigured
        ? "A new verification code was sent to your email."
        : "SMTP email delivery is not configured in .env. Use this local development verification code:",
      devVerificationCode: config.capabilities.smtpConfigured ? undefined : code
    });
  }

  if (req.method === "POST" && pathname === "/api/auth/login") {
    if (!checkRateLimit(`login:${ip}`, 25)) {
      return sendJson(res, 429, { error: "Too many login attempts. Please wait a few minutes." });
    }
    const body = await readJsonBody(req);
    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");
    const remember = Boolean(body.remember);

    if (!email || !password) return sendJson(res, 400, { error: "Please enter both email and password." });
    const row = db.prepare("SELECT * FROM users WHERE email = ?").get(email);
    if (!row || !verifyPassword(password, row.password_salt, row.password_hash)) {
      return sendJson(res, 401, { error: "Invalid email or password." });
    }

    const { cookie } = createSessionForUser(row.id, remember);
    return sendJson(res, 200, { user: sanitizeUser(row) }, { "Set-Cookie": cookie });
  }

  if (req.method === "POST" && pathname === "/api/auth/logout") {
    const auth = getAuthenticatedUser(req);
    if (auth) {
      db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(auth.tokenHash);
    }
    return sendJson(res, 200, { ok: true }, { "Set-Cookie": buildClearSessionCookie() });
  }

  if (req.method === "POST" && pathname === "/api/auth/forgot-password") {
    if (!checkRateLimit(`forgot:${ip}`, 10)) {
      return sendJson(res, 429, { error: "Too many password reset requests. Please try again later." });
    }
    const body = await readJsonBody(req);
    const email = String(body.email || "").trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return sendJson(res, 400, { error: "Please enter a valid email address." });
    }
    const row = db.prepare("SELECT id, email_verified FROM users WHERE email = ?").get(email);
    if (!row) {
      return sendJson(res, 200, {
        ok: true,
        emailSent: config.capabilities.smtpConfigured,
        notice: "If an account exists for that email, password reset instructions have been prepared."
      });
    }
    const code = issueAuthCode(row.id, "reset_password");
    return sendJson(res, 200, {
      ok: true,
      emailSent: config.capabilities.smtpConfigured,
      notice: config.capabilities.smtpConfigured
        ? "Password reset code sent to your email."
        : "SMTP email delivery is not configured in .env. In local development, use the reset code below on the Reset Password screen.",
      devResetCode: config.capabilities.smtpConfigured ? undefined : code
    });
  }

  if (req.method === "POST" && pathname === "/api/auth/reset-password") {
    const body = await readJsonBody(req);
    const email = String(body.email || "").trim().toLowerCase();
    const code = String(body.code || "").trim();
    const newPassword = String(body.newPassword || "");
    const confirmPassword = String(body.confirmPassword || "");

    if (!email || !/^\d{6}$/.test(code)) return sendJson(res, 400, { error: "Enter your email and the 6-digit reset code." });
    if (newPassword.length < 8) return sendJson(res, 400, { error: "New password must be at least 8 characters." });
    if (newPassword !== confirmPassword) return sendJson(res, 400, { error: "Passwords do not match." });

    const user = db.prepare("SELECT id FROM users WHERE email = ?").get(email);
    if (!user) return sendJson(res, 400, { error: "Invalid email or reset code." });

    const tok = db.prepare(`
      SELECT * FROM auth_tokens
      WHERE user_id = ? AND type = 'reset_password' AND code = ? AND used_at IS NULL
      ORDER BY expires_at DESC LIMIT 1
    `).get(user.id, code);
    if (!tok || new Date(tok.expires_at).getTime() < Date.now()) {
      return sendJson(res, 400, { error: "Invalid or expired reset code." });
    }

    const { salt, hash } = hashPassword(newPassword);
    const now = new Date().toISOString();
    db.prepare("UPDATE users SET password_hash = ?, password_salt = ? WHERE id = ?").run(hash, salt, user.id);
    db.prepare("UPDATE auth_tokens SET used_at = ? WHERE id = ?").run(now, tok.id);
    db.prepare("DELETE FROM sessions WHERE user_id = ?").run(user.id);
    return sendJson(res, 200, { ok: true, message: "Password updated. You can now sign in with your new password." });
  }

  if (req.method === "PATCH" && pathname === "/api/profile") {
    const auth = getAuthenticatedUser(req);
    if (!auth) return sendJson(res, 401, { error: "Authentication required." });
    const body = await readJsonBody(req);
    const cur = auth.rawRow;

    const fullName = body.fullName !== undefined ? String(body.fullName).trim() : cur.full_name;
    if (fullName.length < 2) return sendJson(res, 400, { error: "Name must be at least 2 characters." });

    const university = body.university !== undefined ? String(body.university).trim() : cur.university;
    const programme = body.programme !== undefined ? String(body.programme).trim() : cur.programme;
    const academicYear = body.academicYear !== undefined ? String(body.academicYear).trim() : cur.academic_year;
    const semester = body.semester !== undefined ? String(body.semester).trim() : cur.semester;
    const avatarUrl = body.avatarUrl !== undefined ? String(body.avatarUrl).slice(0, 500000) : cur.avatar_url;
    const dailyFocusGoal = body.dailyFocusGoal !== undefined ? Math.max(15, Math.min(600, Number(body.dailyFocusGoal) || 60)) : cur.daily_focus_goal;
    const weeklyStudyGoal = body.weeklyStudyGoal !== undefined ? Math.max(30, Math.min(4000, Number(body.weeklyStudyGoal) || 600)) : cur.weekly_study_goal;
    const onboarded = body.onboarded !== undefined ? (body.onboarded ? 1 : 0) : cur.onboarded;
    const preferencesJson = body.preferences !== undefined ? JSON.stringify(body.preferences) : cur.preferences_json;
    const notifPrefsJson = body.notifPrefs !== undefined ? JSON.stringify(body.notifPrefs) : cur.notif_prefs_json;

    db.prepare(`
      UPDATE users SET
        full_name = ?, university = ?, programme = ?, academic_year = ?, semester = ?,
        avatar_url = ?, daily_focus_goal = ?, weekly_study_goal = ?, onboarded = ?,
        preferences_json = ?, notif_prefs_json = ?
      WHERE id = ?
    `).run(
      fullName, university, programme, academicYear, semester,
      avatarUrl, dailyFocusGoal, weeklyStudyGoal, onboarded,
      preferencesJson, notifPrefsJson, auth.user.id
    );

    const updated = db.prepare("SELECT * FROM users WHERE id = ?").get(auth.user.id);
    return sendJson(res, 200, { user: sanitizeUser(updated) });
  }

  if (req.method === "POST" && pathname === "/api/account/change-password") {
    const auth = getAuthenticatedUser(req);
    if (!auth) return sendJson(res, 401, { error: "Authentication required." });
    const body = await readJsonBody(req);
    const currentPassword = String(body.currentPassword || "");
    const newPassword = String(body.newPassword || "");
    if (!verifyPassword(currentPassword, auth.rawRow.password_salt, auth.rawRow.password_hash)) {
      return sendJson(res, 400, { error: "Current password is incorrect." });
    }
    if (newPassword.length < 8) return sendJson(res, 400, { error: "New password must be at least 8 characters." });
    const { salt, hash } = hashPassword(newPassword);
    db.prepare("UPDATE users SET password_hash = ?, password_salt = ? WHERE id = ?").run(hash, salt, auth.user.id);
    return sendJson(res, 200, { ok: true, message: "Password updated successfully." });
  }

  if (req.method === "GET" && pathname === "/api/account/export") {
    const auth = getAuthenticatedUser(req);
    if (!auth) return sendJson(res, 401, { error: "Authentication required." });
    const uid = auth.user.id;
    const payload = {
      exportedAt: new Date().toISOString(),
      profile: auth.user,
      modules: db.prepare("SELECT * FROM modules WHERE user_id = ?").all(uid),
      tasks: db.prepare("SELECT * FROM tasks WHERE user_id = ?").all(uid),
      studySessions: db.prepare("SELECT * FROM study_sessions WHERE user_id = ?").all(uid),
      focusLogs: db.prepare("SELECT * FROM focus_logs WHERE user_id = ?").all(uid),
      notes: db.prepare("SELECT * FROM notes WHERE user_id = ?").all(uid),
      flashcards: db.prepare("SELECT * FROM flashcards WHERE user_id = ?").all(uid),
      quizzes: db.prepare("SELECT * FROM quizzes WHERE user_id = ?").all(uid),
      notifications: db.prepare("SELECT * FROM notifications WHERE user_id = ?").all(uid),
      susFeedback: db.prepare("SELECT * FROM sus_feedback WHERE user_id = ?").all(uid)
    };
    return sendJson(res, 200, payload);
  }

  if (req.method === "DELETE" && pathname === "/api/account") {
    const auth = getAuthenticatedUser(req);
    if (!auth) return sendJson(res, 401, { error: "Authentication required." });
    db.prepare("DELETE FROM users WHERE id = ?").run(auth.user.id);
    return sendJson(res, 200, { ok: true }, { "Set-Cookie": buildClearSessionCookie() });
  }

  return false;
}

module.exports = { handleAuthRoutes };
