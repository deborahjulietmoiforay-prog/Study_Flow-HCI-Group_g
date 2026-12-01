// StudyFlow About & Help (HCI Heuristics, Accessibility Guide, Shortcuts, References)

import { store } from "./state.js";

export function renderHelp() {
  const el = document.getElementById("view-help");
  if (!el) return;

  el.innerHTML = `
    <div class="page-header">
      <div>
        <h2 id="h-help" tabindex="-1">About StudyFlow &amp; Help</h2>
        <p class="muted small">Plan smarter. Study better. Achieve more.</p>
      </div>
    </div>

    <div class="card">
      <h3 class="card-title" style="margin-bottom:8px;">Our Vision</h3>
      <p>University students often juggle multiple modules, assignments, quizzes, projects, and exams in the same week. StudyFlow is designed so students make dedicated time for <strong>actual learning</strong>—clearly separating planned <strong>study sessions</strong> from <strong>academic deadlines</strong>, paired with a Focus Room, Revision Centre, Analytics, and StudyBot AI.</p>
    </div>

    <div class="grid-2">
      <div class="card">
        <h3 class="card-title" style="margin-bottom:8px;">Keyboard Shortcuts</h3>
        <ul style="padding-left:20px;margin:0;">
          <li><kbd>Alt+V</kbd> — Toggle Voice Guide</li>
          <li><kbd>Alt+R</kbd> — Read current screen aloud</li>
          <li><kbd>Alt+M</kbd> — Start/stop Voice Command</li>
          <li><kbd>Alt+S</kbd> — Stop speaking</li>
          <li><kbd>Alt+C</kbd> — Toggle High-Contrast AAA mode</li>
          <li><kbd>U</kbd> — Undo last task delete or completion</li>
          <li><kbd>Esc</kbd> — Stop speaking, close modal, or dismiss toast</li>
        </ul>
      </div>

      <div class="card">
        <h3 class="card-title" style="margin-bottom:8px;">Server &amp; External Integration Status</h3>
        <ul style="padding-left:20px;margin:0;">
          <li><strong>SQLite Database &amp; Scrypt Auth:</strong> Active (local server)</li>
          <li><strong>StudyBot AI (Gemini):</strong> ${store.capabilities.geminiConfigured ? "Configured via server .env" : "Not configured (Offline StudyFlow Helper active)"}</li>
          <li><strong>Email Delivery (SMTP):</strong> ${store.capabilities.smtpConfigured ? "Configured via server .env" : "Not configured (local dev preview mode)"}</li>
          <li><strong>Web Push (VAPID):</strong> ${store.capabilities.pushConfigured ? "Configured" : "Not configured (browser + in-app notifications active)"}</li>
        </ul>
      </div>
    </div>

    <div class="card">
      <h3 class="card-title" style="margin-bottom:8px;">Inclusive Design &amp; Accessibility (WCAG 2.2 AA Target)</h3>
      <ul style="padding-left:20px;margin:0;">
        <li><strong>Blind &amp; Low-Vision:</strong> Semantic landmarks, ARIA live regions, visible focus rings, Voice Guide (<kbd>Alt+V</kbd>), Read Page (<kbd>Alt+R</kbd>), High-Contrast AAA (<kbd>Alt+C</kbd>), Large Text, and text alternatives for all analytics charts.</li>
        <li><strong>Deaf &amp; Hard-of-Hearing:</strong> Visual banners, toasts, and optional device vibration alongside audio chimes.</li>
        <li><strong>Motor Disabilities:</strong> 44px minimum touch targets, full keyboard navigation, voice command alternatives, and no drag-only interactions.</li>
        <li><strong>Cognitive Support:</strong> Plain language, consistent navigation, confirmation dialogs, Undo for destructive actions, Reduced Motion, and adjustable text spacing.</li>
      </ul>
      <p class="muted small" style="margin-top:10px;">Note: Real assistive technology testing (NVDA, VoiceOver, TalkBack) is recommended alongside these controls during usability evaluation.</p>
    </div>

    <div class="card">
      <h3 class="card-title" style="margin-bottom:10px;">HCI Principles Applied (Nielsen, 1994)</h3>
      <table class="sf-table">
        <thead><tr><th>Heuristic</th><th>Implementation in StudyFlow</th></tr></thead>
        <tbody>
          <tr><td>Visibility of system status</td><td>Live sync pill, deadline countdowns, focus ring progress, unread badges, and screen-reader announcements.</td></tr>
          <tr><td>Match with the real world</td><td>Separates Study Sessions from Academic Deadlines; uses student terminology (Modules, Revision Centre, Focus Room).</td></tr>
          <tr><td>User control and freedom</td><td>Undo (<kbd>U</kbd>) on task actions, reschedule/cancel sessions, pause/reset focus timer, full data export &amp; account deletion.</td></tr>
          <tr><td>Error prevention &amp; recovery</td><td>Form validation with inline alerts, confirmation dialogs before deletes, offline draft queueing so work is not lost.</td></tr>
          <tr><td>Accessibility &amp; Help</td><td>StudyBot AI + offline helper, Voice Guide, keyboard shortcuts, and built-in SUS usability evaluation.</td></tr>
        </tbody>
      </table>
    </div>
  `;
}
