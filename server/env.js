"use strict";

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const ROOT_DIR = path.resolve(__dirname, "..");

function loadDotEnv() {
  const envPath = path.join(ROOT_DIR, ".env");
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!(key in process.env)) {
      process.env[key] = val;
    }
  }
}

loadDotEnv();

const config = {
  ROOT_DIR,
  PUBLIC_DIR: path.join(ROOT_DIR, "public"),
  DATA_DIR: path.join(ROOT_DIR, "data"),
  UPLOADS_DIR: path.join(ROOT_DIR, "uploads"),
  PORT: Number(process.env.PORT) || 3000,
  HOST: process.env.HOST || (process.env.PORT ? "0.0.0.0" : "127.0.0.1"),
  NODE_ENV: process.env.NODE_ENV || "development",
  SESSION_SECRET: process.env.SESSION_SECRET || crypto.randomBytes(32).toString("hex"),
  GEMINI_API_KEY: (process.env.GEMINI_API_KEY || "").trim(),
  GEMINI_MODEL: (process.env.GEMINI_MODEL || "gemini-2.5-flash").trim(),
  SMTP_HOST: (process.env.SMTP_HOST || "").trim(),
  SMTP_PORT: Number(process.env.SMTP_PORT) || 587,
  SMTP_USER: (process.env.SMTP_USER || "").trim(),
  SMTP_PASS: (process.env.SMTP_PASS || "").trim(),
  SMTP_FROM: (process.env.SMTP_FROM || "StudyFlow <no-reply@studyflow.local>").trim(),
  VAPID_PUBLIC_KEY: (process.env.VAPID_PUBLIC_KEY || "").trim(),
  VAPID_PRIVATE_KEY: (process.env.VAPID_PRIVATE_KEY || "").trim()
};

config.capabilities = {
  geminiConfigured: Boolean(config.GEMINI_API_KEY),
  smtpConfigured: Boolean(config.SMTP_HOST && config.SMTP_USER && config.SMTP_PASS),
  pushConfigured: Boolean(config.VAPID_PUBLIC_KEY && config.VAPID_PRIVATE_KEY)
};

module.exports = config;
