# StudyFlow — Smart Student Study Management Platform

**Plan smarter. Study better. Achieve more.**

StudyFlow is an accessible, responsive university student productivity platform built to help students make dedicated time for **actual learning**—clearly separating **planned study sessions** from **academic deadlines**.

## Quick Start (Local Development)

**Prerequisites:** Node.js `>= 22.5` (uses built-in `node:sqlite` and `node:crypto`—no `npm install` required!).

1. **(Optional)** Copy `.env.example` to `.env` if you want to enable server-side Gemini AI, SMTP email delivery, or Web Push:
   ```bash
   copy .env.example .env
   ```
2. Start the StudyFlow server:
   - **Windows one-click:** Double-click `Start-StudyFlow.bat`
   - **Or via terminal:**
     ```bash
     npm start
     ```
3. Open **http://127.0.0.1:3000** in your browser.

### Deploying Online (Render / Railway)
Connect this GitHub repository to a Node.js host such as **Render** or **Railway** with Start Command `npm start`. The server automatically binds to `0.0.0.0` on the platform's `PORT`.

### Demo Student Account
- **Email:** `student@studyflow.edu`
- **Password:** `study123`
- Includes clearly-labelled `(Sample)` modules, study sessions, deadlines, revision notes, flashcards, and a practice quiz.

## External Configuration & Honest Fallbacks
- **StudyBot AI (`GEMINI_API_KEY`):** API keys are kept strictly on the server (`.env`) and never exposed in frontend code. When `GEMINI_API_KEY` is blank, StudyBot clearly displays **Offline StudyFlow Helper** mode (answering StudyFlow usage questions and inspecting live tasks/sessions without pretending to be a general AI model).
- **Email Delivery (`SMTP_*`):** When unconfigured, email verification and password reset flows transparently display a local development 6-digit code and clearly state that SMTP email delivery is not configured.
- **Browser Notifications:** Uses the standard browser `Notification` API with explicit user consent, paired with in-app visual notifications and optional vibration.

## Architecture Overview
- `server/` — Node.js HTTP server (`index.js`), SQLite database (`db.js`), `scrypt` password hashing + `HttpOnly` sessions (`auth.js`), and REST route handlers (`routes/auth.js`, `routes/workspace.js`, `routes/learning.js`).
- `public/` — Modular ES-module frontend (`css/tokens.css`, `layout.css`, `components.css`, `js/*.js`), PWA `manifest.json`, and offline caching `sw.js`.
- `HCI Project Group G/hci 2/` — Original pre-upgrade project preserved untouched as backup.
