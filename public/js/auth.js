// StudyFlow Public & Authentication Views
// Screens: Landing, Sign-up, Login, Forgot Password, Password Reset, Email Verification, Student Onboarding

import { api } from "./api.js";
import { store } from "./state.js";
import { a11y, playTone, setVoiceGuide, speak } from "./a11y.js";
import { esc, toast } from "./ui.js";

let lastDevCode = "";
let lastResetEmail = "";
let onAuthSuccessCallback = null;

export function setAuthSuccessHandler(fn) {
  onAuthSuccessCallback = fn;
}

function bindPasswordToggle(btnId, inputId) {
  const btn = document.getElementById(btnId);
  const inp = document.getElementById(inputId);
  if (!btn || !inp) return;
  btn.addEventListener("click", () => {
    const show = inp.type === "password";
    inp.type = show ? "text" : "password";
    btn.textContent = show ? "Hide" : "Show";
    btn.setAttribute("aria-pressed", String(show));
  });
}

export function renderPublicView(view = "landing") {
  const mount = document.getElementById("publicMain");
  if (!mount) return;

  if (view === "landing") {
    mount.innerHTML = `
      <div class="landing-main">
        <div class="auth-a11y-bar" role="region" aria-label="Accessibility quick start">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;">
            <p style="margin:0;"><strong>Inclusive by design:</strong> Press <strong>Voice Guide</strong> (<kbd>Alt+V</kbd>) for spoken guidance, or <strong>Read Page</strong> (<kbd>Alt+R</kbd>) anytime.</p>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <button type="button" id="landVoiceBtn" class="btn sm primary">Turn on Voice Guide</button>
              <button type="button" id="landDemoBtn" class="btn sm">Try Demo Account</button>
            </div>
          </div>
        </div>

        <section class="hero-grid" aria-labelledby="heroHeading">
          <div>
            <span class="hero-pill">Built for university students · WCAG 2.2 AA focused</span>
            <h1 id="heroHeading" class="hero-title">Make time for <span class="grad-text">real learning</span>, not just deadlines.</h1>
            <p class="hero-lead">
              StudyFlow separates your <strong>planned study sessions</strong> from your <strong>academic deadlines</strong>—combining module management, a smart study planner, Focus Room timer, Revision Centre, and StudyBot AI in one calm, accessible workspace.
            </p>
            <div class="hero-cta">
              <button type="button" id="heroSignup" class="btn primary">Create free student account</button>
              <button type="button" id="heroLogin" class="btn">Sign in</button>
            </div>
            <p class="muted small">Works on slow mobile data with offline draft caching · Private, hashed accounts · Zero ads.</p>
          </div>

          <aside class="hero-preview-card" aria-label="StudyFlow feature snapshot">
            <div class="card-header">
              <strong>Today's StudyFlow Snapshot</strong>
              <span class="badge primary">Plan smarter</span>
            </div>
            <div class="item-list">
              <div class="item-row">
                <span class="module-dot" style="background:#7657E8;margin-top:6px;"></span>
                <div class="item-body">
                  <div class="item-title">Study Session: Binary Trees &amp; Recursion</div>
                  <div class="item-meta"><span class="badge primary">Study Session</span><span>18:00 · 45 min · Reminder 15m before</span></div>
                </div>
              </div>
              <div class="item-row">
                <span class="module-dot" style="background:#FF6B81;margin-top:6px;"></span>
                <div class="item-body">
                  <div class="item-title">Deadline: Applied Statistics Quiz</div>
                  <div class="item-meta"><span class="badge bad">Academic Deadline</span><span>Tomorrow · 14:00 · High Priority</span></div>
                </div>
              </div>
              <div class="item-row">
                <span class="module-dot" style="background:#32C5D2;margin-top:6px;"></span>
                <div class="item-body">
                  <div class="item-title">Focus Room · 25 min Pomodoro + Rain Ambience</div>
                  <div class="item-meta"><span class="badge cyan">Focus Room</span><span>Daily goal: 60 min</span></div>
                </div>
              </div>
            </div>
          </aside>
        </section>

        <section aria-labelledby="pillarsHeading">
          <h2 id="pillarsHeading" style="font-size:1.35em;margin-bottom:12px;">Everything you need to balance modules, assignments, and exams</h2>
          <div class="feature-grid">
            <article class="card"><h3>📅 Smart Study Planner</h3><p class="muted small" style="margin-top:6px;">Schedule dedicated study sessions with Daily, Weekly, and Monthly views—clearly separated from assignment deadlines.</p></article>
            <article class="card"><h3>⏱️ Focus Room</h3><p class="muted small" style="margin-top:6px;">15 to 60-minute or custom focus sessions, breaks, ambient soundscapes, and post-session reflection.</p></article>
            <article class="card"><h3>🧠 Revision Centre &amp; StudyBot</h3><p class="muted small" style="margin-top:6px;">Organise module notes, flashcards, quizzes, and ask StudyBot AI for step-by-step explanations.</p></article>
            <article class="card"><h3>♿ Accessible for Everyone</h3><p class="muted small" style="margin-top:6px;">Screen-reader semantics, Voice Guide, voice commands, High Contrast AAA, Large Text, and Reduced Motion.</p></article>
          </div>
        </section>
      </div>
    `;
    document.getElementById("heroSignup")?.addEventListener("click", () => renderPublicView("signup"));
    document.getElementById("heroLogin")?.addEventListener("click", () => renderPublicView("login"));
    document.getElementById("landVoiceBtn")?.addEventListener("click", () => setVoiceGuide(!a11y.voiceGuide, true));
    document.getElementById("landDemoBtn")?.addEventListener("click", () => {
      renderPublicView("login");
      const em = document.getElementById("loginEmail");
      const pw = document.getElementById("loginPassword");
      if (em && pw) { em.value = "student@studyflow.edu"; pw.value = "study123"; }
      toast("Demo credentials filled. Click Sign in to explore.");
    });
    return;
  }

  if (view === "login") {
    mount.innerHTML = `
      <div class="auth-container">
        <div class="card">
          <h1 style="font-size:1.5em;margin-bottom:4px;">Welcome back</h1>
          <p class="muted small" style="margin-bottom:18px;">Sign in to your StudyFlow student account.</p>
          <form id="loginForm" novalidate>
            <div class="field">
              <label for="loginEmail">Email address</label>
              <input id="loginEmail" type="email" autocomplete="username" placeholder="you@university.edu" required>
            </div>
            <div class="field">
              <label for="loginPassword">Password</label>
              <div class="pw-wrap">
                <input id="loginPassword" type="password" autocomplete="current-password" placeholder="Enter your password" required>
                <button type="button" id="toggleLoginPw" class="btn sm" aria-pressed="false">Show</button>
              </div>
            </div>
            <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:12px;">
              <label class="check-row" style="margin:0;padding:0;"><input id="loginRemember" type="checkbox" checked><span>Keep me signed in</span></label>
              <button type="button" id="goForgot" class="link-btn">Forgot password?</button>
            </div>
            <div id="loginErr" class="err-msg" role="alert" style="margin-bottom:10px;"></div>
            <button type="submit" id="loginSubmit" class="btn primary full">Sign in</button>
          </form>

          <div class="info-banner" style="margin-top:18px;">
            <strong>Demo Student Account:</strong> <code>student@studyflow.edu</code> / <code>study123</code>
            <div style="margin-top:8px;"><button type="button" id="fillDemoBtn" class="btn sm">Fill demo credentials</button></div>
          </div>

          <p style="text-align:center;margin-top:14px;">
            New to StudyFlow? <button type="button" id="goSignup" class="link-btn">Create an account</button>
          </p>
        </div>
      </div>
    `;
    bindPasswordToggle("toggleLoginPw", "loginPassword");
    document.getElementById("goSignup")?.addEventListener("click", () => renderPublicView("signup"));
    document.getElementById("goForgot")?.addEventListener("click", () => renderPublicView("forgot"));
    document.getElementById("fillDemoBtn")?.addEventListener("click", () => {
      document.getElementById("loginEmail").value = "student@studyflow.edu";
      document.getElementById("loginPassword").value = "study123";
      toast("Demo credentials filled.");
    });
    document.getElementById("loginForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const errEl = document.getElementById("loginErr");
      const btn = document.getElementById("loginSubmit");
      errEl.textContent = "";
      btn.disabled = true;
      btn.textContent = "Signing in...";
      try {
        const res = await api("/api/auth/login", {
          method: "POST",
          body: {
            email: document.getElementById("loginEmail").value.trim(),
            password: document.getElementById("loginPassword").value,
            remember: document.getElementById("loginRemember").checked
          }
        });
        store.user = res.user;
        playTone("success");
        if (!res.user.emailVerified) {
          renderPublicView("verify");
        } else if (!res.user.onboarded) {
          renderPublicView("onboarding");
        } else {
          onAuthSuccessCallback?.();
        }
      } catch (err) {
        errEl.textContent = err.message;
        playTone("error");
        speak(err.message, { assertive: true, sr: true });
      } finally {
        btn.disabled = false;
        btn.textContent = "Sign in";
      }
    });
    return;
  }

  if (view === "signup") {
    mount.innerHTML = `
      <div class="auth-container">
        <div class="card">
          <h1 style="font-size:1.5em;margin-bottom:4px;">Create your StudyFlow account</h1>
          <p class="muted small" style="margin-bottom:18px;">Plan smarter. Study better. Achieve more.</p>
          <form id="signupForm" novalidate>
            <div class="field">
              <label for="suName">Full name</label>
              <input id="suName" type="text" autocomplete="name" placeholder="e.g. Ama Mensah" required>
            </div>
            <div class="field">
              <label for="suEmail">Email address</label>
              <input id="suEmail" type="email" autocomplete="email" placeholder="ama@university.edu" required>
            </div>
            <div class="field">
              <label for="suUni">University / College</label>
              <input id="suUni" type="text" placeholder="e.g. University of Ghana" required>
            </div>
            <div class="field">
              <label for="suPw">Password <span class="muted small">(minimum 8 characters)</span></label>
              <div class="pw-wrap">
                <input id="suPw" type="password" autocomplete="new-password" placeholder="Create a strong password" required>
                <button type="button" id="toggleSuPw" class="btn sm" aria-pressed="false">Show</button>
              </div>
            </div>
            <div class="field">
              <label for="suConfirm">Confirm password</label>
              <input id="suConfirm" type="password" autocomplete="new-password" placeholder="Re-enter your password" required>
            </div>
            <label class="check-row">
              <input id="suTerms" type="checkbox">
              <span>I agree to the StudyFlow Terms of Use and Privacy Notice (my study data stays private to my account).</span>
            </label>
            <div id="suErr" class="err-msg" role="alert" style="margin-bottom:10px;"></div>
            <button type="submit" id="suSubmit" class="btn primary full">Create account</button>
          </form>
          <p style="text-align:center;margin-top:14px;">
            Already have an account? <button type="button" id="goLogin" class="link-btn">Sign in</button>
          </p>
        </div>
      </div>
    `;
    bindPasswordToggle("toggleSuPw", "suPw");
    document.getElementById("goLogin")?.addEventListener("click", () => renderPublicView("login"));
    document.getElementById("signupForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const errEl = document.getElementById("suErr");
      const btn = document.getElementById("suSubmit");
      errEl.textContent = "";
      btn.disabled = true;
      btn.textContent = "Creating account...";
      try {
        const res = await api("/api/auth/register", {
          method: "POST",
          body: {
            fullName: document.getElementById("suName").value.trim(),
            email: document.getElementById("suEmail").value.trim(),
            university: document.getElementById("suUni").value.trim(),
            password: document.getElementById("suPw").value,
            confirmPassword: document.getElementById("suConfirm").value,
            agreedTerms: document.getElementById("suTerms").checked
          }
        });
        store.user = res.user;
        lastDevCode = res.devVerificationCode || "";
        playTone("success");
        toast("Account created! Please verify your email.");
        renderPublicView("verify");
      } catch (err) {
        errEl.textContent = err.message;
        playTone("error");
        speak(err.message, { assertive: true, sr: true });
      } finally {
        btn.disabled = false;
        btn.textContent = "Create account";
      }
    });
    return;
  }

  if (view === "verify") {
    mount.innerHTML = `
      <div class="auth-container">
        <div class="card">
          <h1 style="font-size:1.45em;margin-bottom:6px;">Verify your email</h1>
          <p class="muted small">Enter the 6-digit verification code for <strong>${esc(store.user?.email || "")}</strong>.</p>
          ${lastDevCode ? `
            <div class="info-banner warn" style="margin-top:12px;">
              <strong>SMTP not configured in .env:</strong> Email delivery is running in local development preview mode. Your 6-digit verification code is: <strong style="font-size:1.15em;">${esc(lastDevCode)}</strong>
            </div>
          ` : `
            <div class="info-banner" style="margin-top:12px;">
              If you don't see your code, click <strong>Resend code</strong> below.
            </div>
          `}
          <form id="verifyForm" novalidate style="margin-top:14px;">
            <div class="field">
              <label for="verifyCode">6-digit verification code</label>
              <input id="verifyCode" type="text" inputmode="numeric" maxlength="6" placeholder="e.g. 123456" value="${esc(lastDevCode)}">
            </div>
            <div id="verifyErr" class="err-msg" role="alert" style="margin-bottom:10px;"></div>
            <div class="form-actions">
              <button type="submit" class="btn primary">Verify email</button>
              <button type="button" id="resendVerifyBtn" class="btn">Resend code</button>
              <button type="button" id="skipVerifyLater" class="link-btn">Continue to onboarding</button>
            </div>
          </form>
        </div>
      </div>
    `;
    document.getElementById("skipVerifyLater")?.addEventListener("click", () => renderPublicView("onboarding"));
    document.getElementById("resendVerifyBtn")?.addEventListener("click", async () => {
      try {
        const res = await api("/api/auth/resend-verification", { method: "POST" });
        lastDevCode = res.devVerificationCode || "";
        toast(res.notice || "New code generated.");
        renderPublicView("verify");
      } catch (err) { toast(err.message); }
    });
    document.getElementById("verifyForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const errEl = document.getElementById("verifyErr");
      errEl.textContent = "";
      try {
        const res = await api("/api/auth/verify-email", {
          method: "POST",
          body: { code: document.getElementById("verifyCode").value.trim() }
        });
        store.user = res.user;
        lastDevCode = "";
        playTone("complete");
        toast("Email verified!");
        if (!res.user.onboarded) renderPublicView("onboarding");
        else onAuthSuccessCallback?.();
      } catch (err) {
        errEl.textContent = err.message;
        playTone("error");
      }
    });
    return;
  }

  if (view === "forgot") {
    mount.innerHTML = `
      <div class="auth-container">
        <div class="card">
          <h1 style="font-size:1.45em;margin-bottom:6px;">Forgot password</h1>
          <p class="muted small" style="margin-bottom:16px;">Enter your registered email address to request a 6-digit password reset code.</p>
          <form id="forgotForm" novalidate>
            <div class="field">
              <label for="forgotEmail">Email address</label>
              <input id="forgotEmail" type="email" placeholder="you@university.edu" required>
            </div>
            <div id="forgotErr" class="err-msg" role="alert"></div>
            <div id="forgotInfo" class="info-banner warn" hidden style="margin-top:10px;"></div>
            <div class="form-actions" style="margin-top:12px;">
              <button type="submit" class="btn primary">Send reset code</button>
              <button type="button" id="goResetNow" class="btn">I already have a code</button>
              <button type="button" id="backLogin" class="link-btn">Back to sign in</button>
            </div>
          </form>
        </div>
      </div>
    `;
    document.getElementById("backLogin")?.addEventListener("click", () => renderPublicView("login"));
    document.getElementById("goResetNow")?.addEventListener("click", () => renderPublicView("reset"));
    document.getElementById("forgotForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const errEl = document.getElementById("forgotErr");
      const infoEl = document.getElementById("forgotInfo");
      errEl.textContent = "";
      try {
        lastResetEmail = document.getElementById("forgotEmail").value.trim();
        const res = await api("/api/auth/forgot-password", { method: "POST", body: { email: lastResetEmail } });
        lastDevCode = res.devResetCode || "";
        infoEl.hidden = false;
        infoEl.innerHTML = `${esc(res.notice)}${lastDevCode ? ` Dev reset code: <strong>${esc(lastDevCode)}</strong>` : ""}`;
        toast("Reset code ready.");
      } catch (err) {
        errEl.textContent = err.message;
        playTone("error");
      }
    });
    return;
  }

  if (view === "reset") {
    mount.innerHTML = `
      <div class="auth-container">
        <div class="card">
          <h1 style="font-size:1.45em;margin-bottom:6px;">Reset your password</h1>
          <p class="muted small" style="margin-bottom:16px;">Enter your email, 6-digit reset code, and new password.</p>
          <form id="resetForm" novalidate>
            <div class="field">
              <label for="rsEmail">Email address</label>
              <input id="rsEmail" type="email" value="${esc(lastResetEmail)}" required>
            </div>
            <div class="field">
              <label for="rsCode">6-digit reset code</label>
              <input id="rsCode" type="text" maxlength="6" value="${esc(lastDevCode)}" required>
            </div>
            <div class="field">
              <label for="rsNewPw">New password (min 8 chars)</label>
              <div class="pw-wrap">
                <input id="rsNewPw" type="password" required>
                <button type="button" id="toggleRsPw" class="btn sm" aria-pressed="false">Show</button>
              </div>
            </div>
            <div class="field">
              <label for="rsConfirmPw">Confirm new password</label>
              <input id="rsConfirmPw" type="password" required>
            </div>
            <div id="rsErr" class="err-msg" role="alert" style="margin-bottom:10px;"></div>
            <div class="form-actions">
              <button type="submit" class="btn primary">Update password</button>
              <button type="button" id="rsBackLogin" class="link-btn">Back to sign in</button>
            </div>
          </form>
        </div>
      </div>
    `;
    bindPasswordToggle("toggleRsPw", "rsNewPw");
    document.getElementById("rsBackLogin")?.addEventListener("click", () => renderPublicView("login"));
    document.getElementById("resetForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const errEl = document.getElementById("rsErr");
      errEl.textContent = "";
      try {
        const res = await api("/api/auth/reset-password", {
          method: "POST",
          body: {
            email: document.getElementById("rsEmail").value.trim(),
            code: document.getElementById("rsCode").value.trim(),
            newPassword: document.getElementById("rsNewPw").value,
            confirmPassword: document.getElementById("rsConfirmPw").value
          }
        });
        lastDevCode = "";
        playTone("success");
        toast(res.message);
        renderPublicView("login");
      } catch (err) {
        errEl.textContent = err.message;
        playTone("error");
      }
    });
    return;
  }

  if (view === "onboarding") {
    mount.innerHTML = `
      <div class="auth-container" style="max-width:600px;">
        <div class="card">
          <span class="badge primary" style="margin-bottom:8px;">Welcome, ${esc(store.user?.fullName || "Student")}</span>
          <h1 style="font-size:1.5em;margin-bottom:6px;">Set up your student profile</h1>
          <p class="muted small" style="margin-bottom:18px;">Tell StudyFlow about your programme and study goals so your dashboard and planner fit your semester.</p>
          <form id="onboardForm" novalidate>
            <div class="form-row">
              <div class="field">
                <label for="obProg">Programme / Department</label>
                <input id="obProg" type="text" placeholder="e.g. BSc Computer Science" value="${esc(store.user?.programme || "")}">
              </div>
              <div class="field">
                <label for="obYear">Academic year</label>
                <select id="obYear">
                  <option value="Year 1">Year 1</option>
                  <option value="Year 2" selected>Year 2</option>
                  <option value="Year 3">Year 3</option>
                  <option value="Year 4">Year 4</option>
                  <option value="Postgraduate">Postgraduate</option>
                </select>
              </div>
            </div>
            <div class="form-row">
              <div class="field">
                <label for="obSem">Semester</label>
                <select id="obSem">
                  <option value="Semester 1">Semester 1</option>
                  <option value="Semester 2">Semester 2</option>
                  <option value="Summer / Trimester">Summer / Trimester</option>
                </select>
              </div>
              <div class="field">
                <label for="obDailyGoal">Daily focus goal (minutes)</label>
                <input id="obDailyGoal" type="number" min="15" max="360" value="${store.user?.dailyFocusGoal || 60}">
              </div>
            </div>
            <div class="field">
              <label for="obFirstMod">Add your first module now (optional)</label>
              <div class="form-row">
                <input id="obFirstCode" type="text" placeholder="Code e.g. CS204" style="max-width:150px;">
                <input id="obFirstMod" type="text" placeholder="Module name e.g. Human Computer Interaction">
              </div>
            </div>
            <div class="form-actions">
              <button type="submit" class="btn primary">Finish setup &amp; open Dashboard</button>
              <button type="button" id="obSkip" class="btn">Skip for now</button>
            </div>
          </form>
        </div>
      </div>
    `;
    const finish = async (withForm) => {
      try {
        const payload = withForm
          ? {
              programme: document.getElementById("obProg").value.trim(),
              academicYear: document.getElementById("obYear").value,
              semester: document.getElementById("obSem").value,
              dailyFocusGoal: Number(document.getElementById("obDailyGoal").value) || 60,
              onboarded: true
            }
          : { onboarded: true };
        const res = await api("/api/profile", { method: "PATCH", body: payload });
        store.user = res.user;
        if (withForm) {
          const code = document.getElementById("obFirstCode").value.trim();
          const name = document.getElementById("obFirstMod").value.trim();
          if (code && name) {
            await api("/api/modules", { method: "POST", body: { code, name, color: "#7657E8", weeklyGoalMins: 180 } });
          }
        }
        playTone("complete");
        onAuthSuccessCallback?.();
      } catch (err) {
        toast(err.message);
      }
    };
    document.getElementById("onboardForm")?.addEventListener("submit", (e) => { e.preventDefault(); finish(true); });
    document.getElementById("obSkip")?.addEventListener("click", () => finish(false));
  }
}
