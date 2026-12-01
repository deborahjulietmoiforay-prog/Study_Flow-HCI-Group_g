// StudyFlow Settings (Profile, Accessibility, Account & Privacy)

import { api } from "./api.js";
import { store, notify } from "./state.js";
import { a11y, applyA11y, playTone, saveA11y, setVoiceGuide, speak } from "./a11y.js";
import { bindAppearanceControls, renderAppearanceControlsHtml } from "./appearance.js";
import { confirmAction, esc, readFileAsBase64, toast } from "./ui.js";

let settingsTab = "profile"; // "profile" | "accessibility" | "account"

export function renderSettings(onLoggedOut) {
  const el = document.getElementById("view-settings");
  if (!el || !store.user) return;
  const u = store.user;

  let contentHtml = "";
  if (settingsTab === "profile") {
    contentHtml = `
      <form id="profForm" class="card" novalidate>
        <h3 class="card-title" style="margin-bottom:14px;">Student Profile &amp; Goals</h3>
        <div style="display:flex;align-items:center;gap:14px;margin-bottom:16px;flex-wrap:wrap;">
          <div class="avatar-circle" style="width:64px;height:64px;font-size:1.4em;">
            ${u.avatarUrl ? `<img src="${esc(u.avatarUrl)}" alt="Profile photo">` : esc(u.fullName.charAt(0).toUpperCase())}
          </div>
          <div>
            <label for="profPhoto" class="btn sm">Upload profile photo</label>
            <input id="profPhoto" type="file" accept="image/png,image/jpeg,image/webp" class="sr">
            <p class="muted small" style="margin-top:4px;">PNG, JPG or WebP (max 300 KB recommended).</p>
          </div>
        </div>
        <div class="form-row">
          <div class="field"><label for="pName">Full name</label><input id="pName" type="text" value="${esc(u.fullName)}" required></div>
          <div class="field"><label for="pUni">University / College</label><input id="pUni" type="text" value="${esc(u.university)}"></div>
        </div>
        <div class="form-row">
          <div class="field"><label for="pProg">Programme / Department</label><input id="pProg" type="text" value="${esc(u.programme)}"></div>
          <div class="field"><label for="pYear">Academic year</label><input id="pYear" type="text" value="${esc(u.academicYear)}" placeholder="e.g. Year 2"></div>
          <div class="field"><label for="pSem">Semester</label><input id="pSem" type="text" value="${esc(u.semester)}" placeholder="e.g. Semester 1"></div>
        </div>
        <div class="form-row">
          <div class="field"><label for="pDaily">Daily focus goal (minutes)</label><input id="pDaily" type="number" min="15" max="600" value="${u.dailyFocusGoal || 60}"></div>
          <div class="field"><label for="pWeekly">Weekly study goal (minutes)</label><input id="pWeekly" type="number" min="30" max="4000" value="${u.weeklyStudyGoal || 600}"></div>
        </div>
        <button type="submit" class="btn primary">Save profile</button>
      </form>
    `;
  } else if (settingsTab === "accessibility") {
    contentHtml = `
      <div class="card" id="settingsAppearanceCard">
        <h3 class="card-title" style="margin-bottom:12px;">Text Size &amp; Preferred Colour / Gradient</h3>
        ${renderAppearanceControlsHtml()}
      </div>

      <div class="card">
        <h3 class="card-title" style="margin-bottom:12px;">Accessibility &amp; Display Preferences</h3>
        <div class="form-row">
          <div class="field">
            <label for="aTheme">Colour theme</label>
            <select id="aTheme">
              <option value="light" ${a11y.theme === "light" ? "selected" : ""}>Light mode (Soft Lavender White)</option>
              <option value="dark" ${a11y.theme === "dark" ? "selected" : ""}>Dark mode (Deep Midnight)</option>
              <option value="system" ${a11y.theme === "system" ? "selected" : ""}>System preference</option>
            </select>
          </div>
          <div class="field">
            <label for="aRate">Voice Guide speech speed</label>
            <select id="aRate">
              <option value="0.8" ${a11y.speechRate === 0.8 ? "selected" : ""}>Slow (0.8x)</option>
              <option value="1" ${a11y.speechRate === 1 ? "selected" : ""}>Normal (1.0x)</option>
              <option value="1.25" ${a11y.speechRate === 1.25 ? "selected" : ""}>Fast (1.25x)</option>
              <option value="1.5" ${a11y.speechRate === 1.5 ? "selected" : ""}>Faster (1.5x)</option>
            </select>
          </div>
        </div>
        <label class="check-row"><input id="aBig" type="checkbox" ${a11y.big ? "checked" : ""}><span>Large text size (19px base)</span></label>
        <label class="check-row"><input id="aHc" type="checkbox" ${a11y.highContrast ? "checked" : ""}><span>High-contrast AAA mode (Alt+C)</span></label>
        <label class="check-row"><input id="aWide" type="checkbox" ${a11y.wideText ? "checked" : ""}><span>Adjustable text spacing (wider line &amp; letter spacing for readability)</span></label>
        <label class="check-row"><input id="aMotion" type="checkbox" ${a11y.reduceMotion ? "checked" : ""}><span>Reduced motion (disables transitions and animations)</span></label>
        <label class="check-row"><input id="aVoice" type="checkbox" ${a11y.voiceGuide ? "checked" : ""}><span>Voice Guide — speak focused controls, errors, and StudyBot replies (Alt+V)</span></label>
        <label class="check-row"><input id="aCues" type="checkbox" ${a11y.audioCues ? "checked" : ""}><span>Audio earcon cues for saves, completions, and errors</span></label>
        <div class="form-actions" style="margin-top:12px;">
          <button type="button" id="btnTestVoiceSet" class="btn">Test Voice Guide</button>
        </div>
      </div>
    `;
  } else {
    contentHtml = `
      <div class="card">
        <h3 class="card-title" style="margin-bottom:10px;">Account Security &amp; Email Status</h3>
        <p class="small">Signed in as <strong>${esc(u.email)}</strong> · Status: <span class="badge ${u.emailVerified ? "good" : "warn"}">${u.emailVerified ? "Email Verified" : "Unverified"}</span></p>
        ${!u.emailVerified ? `
          <div style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
            <input id="setVerifyCode" type="text" maxlength="6" placeholder="6-digit code" style="min-height:40px;padding:6px 10px;border:2px solid var(--border);border-radius:8px;width:150px;">
            <button type="button" id="setVerifyBtn" class="btn sm primary">Verify email</button>
            <button type="button" id="setResendBtn" class="btn sm">Send / show code</button>
          </div>
          <div id="setVerifyMsg" class="small muted" style="margin-top:6px;"></div>
        ` : ""}
      </div>

      <form id="pwChangeForm" class="card" novalidate>
        <h3 class="card-title" style="margin-bottom:12px;">Change Password</h3>
        <div class="form-row">
          <div class="field"><label for="cpCur">Current password</label><input id="cpCur" type="password" required></div>
          <div class="field"><label for="cpNew">New password (min 8 chars)</label><input id="cpNew" type="password" required></div>
        </div>
        <div id="cpErr" class="err-msg" role="alert" style="margin-bottom:8px;"></div>
        <button type="submit" class="btn primary sm">Update password</button>
      </form>

      <div class="card card-accent-bad">
        <h3 class="card-title" style="margin-bottom:10px;">Privacy, Data Export &amp; Account Deletion</h3>
        <p class="muted small" style="margin-bottom:12px;">You own your student study data. Export a complete JSON copy anytime, or permanently delete your account and all associated records.</p>
        <div class="form-actions">
          <button type="button" id="btnExportData" class="btn">Export my data (JSON)</button>
          <button type="button" id="btnDeleteAcc" class="btn danger">Delete my account</button>
        </div>
      </div>
    `;
  }

  el.innerHTML = `
    <div class="page-header">
      <div>
        <h2 id="h-settings" tabindex="-1">Settings</h2>
        <p class="muted small">Personalise your profile, accessibility controls, and account security.</p>
      </div>
    </div>

    <div class="subtabs" role="tablist" aria-label="Settings sections">
      <button type="button" class="subtab js-stab ${settingsTab === "profile" ? "active" : ""}" data-st="profile">Student Profile</button>
      <button type="button" class="subtab js-stab ${settingsTab === "accessibility" ? "active" : ""}" data-st="accessibility">Accessibility</button>
      <button type="button" class="subtab js-stab ${settingsTab === "account" ? "active" : ""}" data-st="account">Account &amp; Privacy</button>
    </div>

    ${contentHtml}
  `;

  el.querySelectorAll(".js-stab").forEach((b) => b.addEventListener("click", () => { settingsTab = b.dataset.st; renderSettings(onLoggedOut); }));

  // Profile handlers
  document.getElementById("profPhoto")?.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 450 * 1024) return toast("Please choose a smaller profile image (under 450 KB).");
    const encoded = await readFileAsBase64(file);
    const res = await api("/api/profile", { method: "PATCH", body: { avatarUrl: encoded.base64 } });
    store.user = res.user;
    notify("user");
    renderSettings(onLoggedOut);
    toast("Profile photo updated.");
  });

  document.getElementById("profForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      const res = await api("/api/profile", {
        method: "PATCH",
        body: {
          fullName: document.getElementById("pName").value.trim(),
          university: document.getElementById("pUni").value.trim(),
          programme: document.getElementById("pProg").value.trim(),
          academicYear: document.getElementById("pYear").value.trim(),
          semester: document.getElementById("pSem").value.trim(),
          dailyFocusGoal: Number(document.getElementById("pDaily").value) || 60,
          weeklyStudyGoal: Number(document.getElementById("pWeekly").value) || 600
        }
      });
      store.user = res.user;
      notify("user");
      playTone("success");
      toast("Profile saved.");
    } catch (err) { toast(err.message); }
  });

  // Accessibility handlers
  const appCard = document.getElementById("settingsAppearanceCard");
  if (appCard) bindAppearanceControls(appCard);
  document.getElementById("aTheme")?.addEventListener("change", (e) => { a11y.theme = e.target.value; saveA11y(); applyA11y(); });
  document.getElementById("aRate")?.addEventListener("change", (e) => { a11y.speechRate = Number(e.target.value) || 1; saveA11y(); });
  document.getElementById("aBig")?.addEventListener("change", (e) => { a11y.big = e.target.checked; saveA11y(); applyA11y(); });
  document.getElementById("aHc")?.addEventListener("change", (e) => { a11y.highContrast = e.target.checked; saveA11y(); applyA11y(); });
  document.getElementById("aWide")?.addEventListener("change", (e) => { a11y.wideText = e.target.checked; saveA11y(); applyA11y(); });
  document.getElementById("aMotion")?.addEventListener("change", (e) => { a11y.reduceMotion = e.target.checked; saveA11y(); applyA11y(); });
  document.getElementById("aVoice")?.addEventListener("change", (e) => { setVoiceGuide(e.target.checked, true); });
  document.getElementById("aCues")?.addEventListener("change", (e) => { a11y.audioCues = e.target.checked; saveA11y(); });
  document.getElementById("btnTestVoiceSet")?.addEventListener("click", () => {
    speak(`StudyFlow Voice Guide is ready at ${a11y.speechRate}x speed.`, { force: true, sr: true });
  });

  // Account handlers
  document.getElementById("setResendBtn")?.addEventListener("click", async () => {
    const res = await api("/api/auth/resend-verification", { method: "POST" });
    const msg = document.getElementById("setVerifyMsg");
    if (msg) msg.innerHTML = `${esc(res.notice)}${res.devVerificationCode ? ` Code: <strong>${esc(res.devVerificationCode)}</strong>` : ""}`;
  });
  document.getElementById("setVerifyBtn")?.addEventListener("click", async () => {
    try {
      const res = await api("/api/auth/verify-email", { method: "POST", body: { code: document.getElementById("setVerifyCode").value.trim() } });
      store.user = res.user;
      renderSettings(onLoggedOut);
      toast("Email verified!");
    } catch (err) { toast(err.message); }
  });

  document.getElementById("pwChangeForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const errEl = document.getElementById("cpErr");
    errEl.textContent = "";
    try {
      await api("/api/account/change-password", {
        method: "POST",
        body: { currentPassword: document.getElementById("cpCur").value, newPassword: document.getElementById("cpNew").value }
      });
      e.target.reset();
      playTone("success");
      toast("Password updated.");
    } catch (err) { errEl.textContent = err.message; playTone("error"); }
  });

  document.getElementById("btnExportData")?.addEventListener("click", async () => {
    const data = await api("/api/account/export");
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `studyflow-export-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    toast("Personal data exported as JSON.");
  });

  document.getElementById("btnDeleteAcc")?.addEventListener("click", async () => {
    const ok = await confirmAction("Permanently delete your account?", "This will erase your profile, modules, tasks, study sessions, notes, flashcards, and focus history. This cannot be undone.", "Delete account");
    if (!ok) return;
    await api("/api/account", { method: "DELETE" });
    toast("Account deleted.");
    onLoggedOut?.();
  });
}
