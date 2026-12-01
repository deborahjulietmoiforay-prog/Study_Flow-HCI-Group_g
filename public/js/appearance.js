// StudyFlow Appearance Picker (Text Size Adjuster + Preferred Solid Colour & Gradient Picker)

import { a11y, applyA11y, GRADIENT_ACCENTS, playTone, saveA11y, SOLID_ACCENTS } from "./a11y.js";
import { closeModal, esc, openModal, toast } from "./ui.js";

export function renderAppearanceControlsHtml() {
  const curSize = Number(a11y.fontSize) || 17;
  return `
    <div style="margin-bottom:18px;">
      <h4 style="margin-bottom:8px;">Text Size (<span id="appFontLabel">${curSize}px</span>)</h4>
      <div class="text-size-bar">
        <button type="button" id="appFontDec" class="btn sm" aria-label="Decrease text size">A−</button>
        <input id="appFontRange" type="range" min="14" max="24" step="1" value="${curSize}" aria-label="Adjust text size in pixels">
        <button type="button" id="appFontInc" class="btn sm" aria-label="Increase text size">A+</button>
        <button type="button" id="appFontReset" class="btn sm">Default (17px)</button>
      </div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px;">
        ${[[15, "Compact"], [17, "Normal"], [19, "Large"], [22, "Extra Large"]].map(([px, lbl]) => `
          <button type="button" class="chip js-fs-preset ${curSize === px ? "active" : ""}" data-px="${px}">${lbl}</button>
        `).join("")}
      </div>
    </div>

    <div style="margin-bottom:16px;">
      <h4 style="margin-bottom:8px;">Preferred Solid Colour</h4>
      <div class="swatch-grid">
        ${SOLID_ACCENTS.map((s) => `
          <button type="button" class="swatch-btn js-accent-pick ${a11y.accentId === s.id ? "active" : ""}" data-id="${esc(s.id)}">
            <span class="swatch-dot" style="background:${esc(s.bg)};"></span>
            <span>${esc(s.label)}</span>
          </button>
        `).join("")}
      </div>
    </div>

    <div style="margin-bottom:16px;">
      <h4 style="margin-bottom:8px;">Gradient Themes</h4>
      <div class="swatch-grid">
        ${GRADIENT_ACCENTS.map((g) => `
          <button type="button" class="swatch-btn js-accent-pick ${a11y.accentId === g.id ? "active" : ""}" data-id="${esc(g.id)}">
            <span class="swatch-dot" style="background:${esc(g.bg)};"></span>
            <span>${esc(g.label)}</span>
          </button>
        `).join("")}
      </div>
    </div>

    <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding-top:10px;border-top:1px solid var(--border);">
      <label for="appCustomColor" style="font-weight:700;display:inline-flex;align-items:center;gap:10px;cursor:pointer;">
        <span>Pick any custom colour:</span>
        <input id="appCustomColor" type="color" value="${esc(a11y.customColor || "#7657E8")}" style="width:48px;height:38px;padding:2px;border-radius:8px;border:2px solid var(--border);cursor:pointer;">
      </label>
      <div style="display:flex;gap:8px;">
        <button type="button" id="appResetAll" class="btn sm">Reset defaults</button>
      </div>
    </div>
  `;
}

export function bindAppearanceControls(container, onUpdate = null) {
  const updateSize = (px) => {
    const clamped = Math.min(24, Math.max(14, Number(px) || 17));
    a11y.fontSize = clamped;
    a11y.big = clamped >= 19;
    saveA11y();
    applyA11y();
    const lbl = container.querySelector("#appFontLabel");
    const rng = container.querySelector("#appFontRange");
    if (lbl) lbl.textContent = `${clamped}px`;
    if (rng) rng.value = String(clamped);
    container.querySelectorAll(".js-fs-preset").forEach((b) => {
      b.classList.toggle("active", Number(b.dataset.px) === clamped);
    });
    onUpdate?.();
  };

  container.querySelector("#appFontRange")?.addEventListener("input", (e) => updateSize(e.target.value));
  container.querySelector("#appFontDec")?.addEventListener("click", () => updateSize((a11y.fontSize || 17) - 1));
  container.querySelector("#appFontInc")?.addEventListener("click", () => updateSize((a11y.fontSize || 17) + 1));
  container.querySelector("#appFontReset")?.addEventListener("click", () => updateSize(17));
  container.querySelectorAll(".js-fs-preset").forEach((b) => {
    b.addEventListener("click", () => { updateSize(Number(b.dataset.px)); playTone("nav"); });
  });

  container.querySelectorAll(".js-accent-pick").forEach((b) => {
    b.addEventListener("click", () => {
      a11y.accentId = b.dataset.id;
      a11y.highContrast = false;
      saveA11y();
      applyA11y();
      container.querySelectorAll(".js-accent-pick").forEach((x) => x.classList.toggle("active", x.dataset.id === a11y.accentId));
      playTone("nav");
      onUpdate?.();
    });
  });

  container.querySelector("#appCustomColor")?.addEventListener("input", (e) => {
    a11y.accentId = "custom";
    a11y.customColor = e.target.value;
    a11y.highContrast = false;
    saveA11y();
    applyA11y();
    container.querySelectorAll(".js-accent-pick").forEach((x) => x.classList.remove("active"));
    onUpdate?.();
  });

  container.querySelector("#appResetAll")?.addEventListener("click", () => {
    a11y.fontSize = 17;
    a11y.big = false;
    a11y.accentId = "violet";
    a11y.customColor = "#7657E8";
    saveA11y();
    applyA11y();
    updateSize(17);
    container.querySelectorAll(".js-accent-pick").forEach((x) => x.classList.toggle("active", x.dataset.id === "violet"));
    toast("Text size and colour reset to StudyFlow defaults.");
    onUpdate?.();
  });
}

export function openAppearanceModal() {
  openModal("Colour & Text Size", `
    ${renderAppearanceControlsHtml()}
    <div class="form-actions" style="justify-content:flex-end;margin-top:16px;">
      <button type="button" id="appDoneBtn" class="btn primary">Done</button>
    </div>
  `, (body) => {
    bindAppearanceControls(body);
    body.querySelector("#appDoneBtn")?.addEventListener("click", closeModal);
  });
}
