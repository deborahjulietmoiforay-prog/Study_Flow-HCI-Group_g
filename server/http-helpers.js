"use strict";

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const config = require("./env");
const { db } = require("./db");
const { SESSION_COOKIE, parseCookies, hashToken, sanitizeUser } = require("./auth");

const MAX_JSON_BYTES = 6 * 1024 * 1024; // 6 MB (supports base64 PDF/image uploads up to ~4MB)

function setSecurityHeaders(res) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-ancestors 'none';"
  );
}

function sendJson(res, status, data, extraHeaders = {}) {
  setSecurityHeaders(res);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    ...extraHeaders
  });
  res.end(JSON.stringify(data));
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_JSON_BYTES) {
        reject(Object.assign(new Error("Request payload too large (max 4 MB file)."), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (!chunks.length) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch {
        reject(Object.assign(new Error("Invalid JSON body."), { status: 400 }));
      }
    });
    req.on("error", reject);
  });
}

function getAuthenticatedUser(req) {
  const cookies = parseCookies(req);
  const rawToken = cookies[SESSION_COOKIE];
  if (!rawToken) return null;
  const tokenHash = hashToken(rawToken);
  const session = db.prepare(`
    SELECT s.user_id, s.expires_at, u.*
    FROM sessions s
    JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ?
  `).get(tokenHash);
  if (!session) return null;
  if (new Date(session.expires_at).getTime() < Date.now()) {
    db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(tokenHash);
    return null;
  }
  return { user: sanitizeUser(session), rawRow: session, tokenHash };
}

function saveBase64Upload(userId, fileName, base64Data, allowedExts = [".pdf", ".txt", ".md", ".png", ".jpg", ".jpeg", ".webp", ".docx"]) {
  if (!fileName || !base64Data) return null;
  const ext = path.extname(String(fileName)).toLowerCase();
  if (!allowedExts.includes(ext)) {
    throw Object.assign(new Error(`Unsupported file type (${ext || "unknown"}). Allowed: ${allowedExts.join(", ")}`), { status: 400 });
  }
  const cleaned = String(base64Data).replace(/^data:[^;]+;base64,/, "");
  const buf = Buffer.from(cleaned, "base64");
  if (buf.length > 4 * 1024 * 1024) {
    throw Object.assign(new Error("File exceeds the 4 MB upload limit."), { status: 400 });
  }
  const userDir = path.join(config.UPLOADS_DIR, userId);
  fs.mkdirSync(userDir, { recursive: true });
  const safeStoredName = `${Date.now()}_${crypto.randomBytes(6).toString("hex")}${ext}`;
  fs.writeFileSync(path.join(userDir, safeStoredName), buf);
  return {
    originalName: path.basename(String(fileName)).slice(0, 120),
    storedPath: `${userId}/${safeStoredName}`,
    buffer: buf,
    ext
  };
}

function extractReadableTextFromBuffer(buf, ext) {
  if (ext === ".txt" || ext === ".md") {
    return buf.toString("utf8").slice(0, 12000);
  }
  if (ext === ".pdf") {
    // Lightweight printable-text extraction for uncompressed PDF text streams
    const latin = buf.toString("latin1");
    const matches = latin.match(/\(([^()\\]{3,200})\)/g) || [];
    const joined = matches
      .map((m) => m.slice(1, -1).replace(/[^\x20-\x7E\n]/g, " "))
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();
    return joined.slice(0, 12000);
  }
  return "";
}

module.exports = {
  setSecurityHeaders,
  sendJson,
  readJsonBody,
  getAuthenticatedUser,
  saveBase64Upload,
  extractReadableTextFromBuffer
};
