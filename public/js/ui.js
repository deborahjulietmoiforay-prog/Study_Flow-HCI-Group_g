// StudyFlow Shared UI Helpers (Safe DOM, Modals, Toasts, Dates, File Encoding)

import { announceSR, playTone, speak } from "./a11y.js";

let toastTimer = null;
let activeUndoFn = null;

export function esc(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function formatMarkdownLite(text) {
  const safe = esc(text);
  const lines = safe.split(/\r?\n/);
  let html = "";
  let inList = false;
  for (const raw of lines) {
    const line = raw.trimEnd();
    const bullet = line.match(/^\s*(?:[-*•]|\d+[.)])\s+(.*)$/);
    const formatted = (s) =>
      s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
        .replace(/`([^`]+)`/g, "<code>$1</code>");
    if (bullet) {
      if (!inList) { html += "<ul>"; inList = true; }
      html += `<li>${formatted(bullet[1])}</li>`;
    } else {
      if (inList) { html += "</ul>"; inList = false; }
      if (line.trim()) html += `<p>${formatted(line)}</p>`;
    }
  }
  if (inList) html += "</ul>";
  return html;
}

export function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function daysUntil(dateStr) {
  if (!dateStr) return 0;
  const [y, m, d] = dateStr.split("-").map(Number);
  const target = new Date(y, m - 1, d);
  const now = new Date();
  const base = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((target - base) / 86400000);
}

export function formatDateShort(dateStr) {
  if (!dateStr) return "";
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString(undefined, { month: "short", day: "numeric", year: dt.getFullYear() !== new Date().getFullYear() ? "numeric" : undefined });
}

export function deadlineCountdown(task) {
  if (task.status === "completed") return { label: "Completed", cls: "good" };
  const diff = daysUntil(task.due_date);
  if (diff < 0) return { label: `Overdue by ${-diff}d`, cls: "bad" };
  if (diff === 0) return { label: `Due today · ${task.due_time || "23:59"}`, cls: "warn" };
  if (diff === 1) return { label: `Due tomorrow · ${task.due_time || "23:59"}`, cls: "warn" };
  return { label: `In ${diff} days (${formatDateShort(task.due_date)})`, cls: diff <= 3 ? "warn" : "neutral" };
}

export function hideToast() {
  clearTimeout(toastTimer);
  activeUndoFn = null;
  const el = document.getElementById("toast");
  if (el) el.hidden = true;
}

export function toast(msg, undoFn = null) {
  const el = document.getElementById("toast");
  const msgEl = document.getElementById("toastMsg");
  const undoBtn = document.getElementById("toastUndo");
  if (!el || !msgEl) return;
  activeUndoFn = typeof undoFn === "function" ? undoFn : null;
  msgEl.textContent = msg;
  undoBtn.hidden = !activeUndoFn;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, activeUndoFn ? 8500 : 3500);
  announceSR(msg + (activeUndoFn ? " Press U to undo." : ""));
  speak(msg);
}

export function triggerActiveUndo() {
  if (activeUndoFn) {
    const fn = activeUndoFn;
    hideToast();
    fn();
    return true;
  }
  return false;
}

export function openModal(title, bodyHtml, onMount) {
  const dlg = document.getElementById("sfModal");
  document.getElementById("sfModalTitle").textContent = title;
  const body = document.getElementById("sfModalBody");
  body.innerHTML = bodyHtml;
  if (typeof onMount === "function") onMount(body, dlg);
  if (typeof dlg.showModal === "function") dlg.showModal();
  else dlg.setAttribute("open", "");
}

export function closeModal() {
  const dlg = document.getElementById("sfModal");
  if (dlg && dlg.open) dlg.close();
}

export function confirmAction(title, message, okLabel = "Confirm") {
  return new Promise((resolve) => {
    const dlg = document.getElementById("confirmDialog");
    document.getElementById("confirmTitle").textContent = title;
    document.getElementById("confirmDesc").textContent = message;
    const okBtn = document.getElementById("confirmOk");
    const cancelBtn = document.getElementById("confirmCancel");
    okBtn.textContent = okLabel;

    const finish = (val) => {
      okBtn.onclick = null;
      cancelBtn.onclick = null;
      if (dlg.open) dlg.close();
      resolve(val);
    };
    okBtn.onclick = () => finish(true);
    cancelBtn.onclick = () => finish(false);
    dlg.oncancel = () => finish(false);
    dlg.showModal();
  });
}

export function readFileAsBase64(file) {
  return new Promise((resolve, reject) => {
    if (!file) return resolve(null);
    if (file.size > 4 * 1024 * 1024) return reject(new Error("File exceeds the 4 MB limit."));
    const reader = new FileReader();
    reader.onload = () => resolve({ name: file.name, base64: reader.result });
    reader.onerror = () => reject(new Error("Could not read the selected file."));
    reader.readAsDataURL(file);
  });
}

export function initSharedUiHandlers() {
  document.getElementById("sfModalClose")?.addEventListener("click", closeModal);
  document.getElementById("toastClose")?.addEventListener("click", hideToast);
  document.getElementById("toastUndo")?.addEventListener("click", () => {
    playTone("success");
    triggerActiveUndo();
  });
}
