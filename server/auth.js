"use strict";

const crypto = require("node:crypto");
const config = require("./env");

const SESSION_COOKIE = "sf_session";
const rateBuckets = new Map();

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(String(password), salt, 64).toString("hex");
  return { salt, hash: derived };
}

function verifyPassword(password, salt, storedHash) {
  if (!salt || !storedHash) return false;
  const derived = crypto.scryptSync(String(password), salt, 64);
  const storedBuf = Buffer.from(storedHash, "hex");
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

function hashToken(rawToken) {
  return crypto
    .createHmac("sha256", config.SESSION_SECRET)
    .update(String(rawToken))
    .digest("hex");
}

function generateToken() {
  return crypto.randomBytes(32).toString("hex");
}

function generateSixDigitCode() {
  return String(crypto.randomInt(100000, 999999));
}

function parseCookies(req) {
  const header = req.headers.cookie || "";
  const out = {};
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  }
  return out;
}

function buildSessionCookie(rawToken, remember) {
  const maxAge = remember ? 60 * 60 * 24 * 30 : 60 * 60 * 12;
  const parts = [
    `${SESSION_COOKIE}=${encodeURIComponent(rawToken)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${maxAge}`
  ];
  if (config.NODE_ENV === "production") parts.push("Secure");
  return parts.join("; ");
}

function buildClearSessionCookie() {
  const parts = [
    `${SESSION_COOKIE}=`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    "Max-Age=0"
  ];
  if (config.NODE_ENV === "production") parts.push("Secure");
  return parts.join("; ");
}

function checkRateLimit(key, maxAttempts = 20, windowMs = 15 * 60 * 1000) {
  const now = Date.now();
  const entry = rateBuckets.get(key);
  if (!entry || now > entry.resetAt) {
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  entry.count += 1;
  return entry.count <= maxAttempts;
}

function sanitizeUser(row) {
  if (!row) return null;
  let preferences = {};
  let notifPrefs = {};
  try { preferences = JSON.parse(row.preferences_json || "{}"); } catch {}
  try { notifPrefs = JSON.parse(row.notif_prefs_json || "{}"); } catch {}
  return {
    id: row.id,
    fullName: row.full_name,
    email: row.email,
    university: row.university || "",
    programme: row.programme || "",
    academicYear: row.academic_year || "",
    semester: row.semester || "",
    avatarUrl: row.avatar_url || "",
    dailyFocusGoal: Number(row.daily_focus_goal) || 60,
    weeklyStudyGoal: Number(row.weekly_study_goal) || 600,
    emailVerified: Boolean(row.email_verified),
    onboarded: Boolean(row.onboarded),
    preferences,
    notifPrefs,
    createdAt: row.created_at
  };
}

module.exports = {
  SESSION_COOKIE,
  hashPassword,
  verifyPassword,
  hashToken,
  generateToken,
  generateSixDigitCode,
  parseCookies,
  buildSessionCookie,
  buildClearSessionCookie,
  checkRateLimit,
  sanitizeUser
};
