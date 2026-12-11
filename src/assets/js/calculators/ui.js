// @ts-check
import { formatNumber, formatINR, parseAmount } from "./finance.js";
import { renderGrowthChart } from "./chart.js";
import { onceVisible } from "../modules/motion.js";

/**
 * @typedef {Record<string, number>} Values
 * @typedef {object} CalcDef
 * @property {(v: Values) => any} compute
 * @property {(r: any, v: Values) => Record<string, string>} outputs  text for each [data-out]
 * @property {(r: any, v: Values) => ({ rows: any[], target?: number, targetLabel?: string, investedLabel?: string, gainsLabel?: string } | null)} [chart]
 * @property {(v: Values) => string} [check]  message to show when inputs don't make sense
 * @property {(r: any, form: HTMLElement, v: Values) => void} [dom]  extra page updates (bars, states)
 */

/** How each kind of field is shown in its number box. */
const display = {
  inr: (/** @type {number} */ v) => formatNumber(v),
  pct: (/** @type {number} */ v) => String(Math.round(v * 10) / 10),
  int: (/** @type {number} */ v) => String(Math.round(v)),
};
/** Screen-reader text for the slider position. */
const spoken = {
  inr: (/** @type {number} */ v) => formatINR(v),
  pct: (/** @type {number} */ v) => `${display.pct(v)} percent`,
  int: (/** @type {number} */ v) => String(Math.round(v)),
};

/**
 * Wire one calculator form: sliders and number boxes stay in sync, results update
 * as you move (instantly: direct manipulation should never lag), and the chart
 * plays its growth animation once, the first time it scrolls into view.
 * @param {HTMLElement} form
 * @param {CalcDef} def
 */
export function bindCalculator(form, def) {
  /** @type {Values} Fixed inputs (e.g. the tax limit) come from data-consts on the form. */
  const values = JSON.parse(form.dataset.consts || "{}");
  const fields = [...form.querySelectorAll("[data-field]")].map((node) => {
    const root = /** @type {HTMLElement} */ (node);
    const key = /** @type {string} */ (root.dataset.field);
    const kind = /** @type {"inr" | "pct" | "int"} */ (root.dataset.kind || "int");
    const range = /** @type {HTMLInputElement | null} */ (root.querySelector("input[type=range]"));
    const box = /** @type {HTMLInputElement | null} */ (root.querySelector("[data-box]"));
    const min = Number(range?.min ?? root.dataset.min ?? 0);
    const max = Number(range?.max ?? root.dataset.max ?? Infinity);
    return { root, key, kind, range, box, min, max };
  });

  const clamp = (/** @type {number} */ v, /** @type {number} */ lo, /** @type {number} */ hi) => Math.min(hi, Math.max(lo, v));

  /** Keep the number box as wide as its value, so ₹ or % sits right beside the number. */
  const fitBox = (/** @type {typeof fields[number]} */ f) => {
    if (f.box) f.box.style.setProperty("--w", `${Math.max(2, f.box.value.length) + 0.5}ch`);
  };

  const paintRange = (/** @type {typeof fields[number]} */ f, /** @type {number} */ v) => {
    fitBox(f);
    if (!f.range) return;
    const pct = ((clamp(v, f.min, f.max) - f.min) / (f.max - f.min)) * 100;
    f.range.style.setProperty("--fill", `${pct}%`);
    f.range.setAttribute("aria-valuetext", spoken[f.kind](v));
  };

  // Initial values come from the markup (which comes from calculators.json).
  for (const f of fields) {
    const v = f.range ? f.range.valueAsNumber : parseAmount(f.box?.value ?? "");
    values[f.key] = v;
    paintRange(f, v);
  }
  // Radio groups, selects (e.g. tax slab) and yes/no checkboxes (1 when ticked, 0 when not).
  const choiceValue = (/** @type {HTMLInputElement | HTMLSelectElement} */ el) =>
    el instanceof HTMLInputElement && el.type === "checkbox" ? (el.checked ? 1 : 0) : Number(el.value);
  form.querySelectorAll("[data-choice]").forEach((node) => {
    const group = /** @type {HTMLElement} */ (node);
    const key = /** @type {string} */ (group.dataset.choice);
    const checked = /** @type {HTMLInputElement | HTMLSelectElement | null} */ (
      group.querySelector("input:checked, select, input[type=checkbox]")
    );
    if (checked) values[key] = choiceValue(checked);
    group.addEventListener("change", (e) => {
      values[key] = choiceValue(/** @type {HTMLInputElement} */ (e.target));
      update();
    });
  });

  const chartBox = /** @type {HTMLElement | null} */ (form.querySelector("[data-chart]"));
  // The year-by-year table sits inside the calculator, or elsewhere on the page via data-table="<id>".
  const tableBody = (form.dataset.table ? document.getElementById(form.dataset.table) : form.querySelector("[data-table]"))?.querySelector("tbody");
  const msg = /** @type {HTMLElement | null} */ (form.querySelector("[data-msg]"));
  let hasAnimated = false;
  let ready = false;

  // Screen readers hear the headline result once the visitor pauses, not on every slider step.
  const heroLabel = form.querySelector(".result-hero__label");
  const heroValue = form.querySelector(".result-hero__value");
  const announcer = document.createElement("p");
  announcer.className = "sr-only";
  announcer.setAttribute("aria-live", "polite");
  form.append(announcer);
  /** @type {number | undefined} */
  let announceTimer;
  const announce = () => {
    clearTimeout(announceTimer);
    announceTimer = window.setTimeout(() => {
      if (heroLabel && heroValue) announcer.textContent = `${heroLabel.textContent}: ${heroValue.textContent}`;
    }, 800);
  };

  const update = (animate = false) => {
    const message = def.check?.(values) ?? "";
    if (msg) {
      msg.textContent = message;
      msg.hidden = !message;
    }
    form.classList.toggle("is-invalid", Boolean(message));
    if (message) return;

    const result = def.compute(values);
    const outputs = def.outputs(result, values);
    for (const [key, text] of Object.entries(outputs)) {
      form.querySelectorAll(`[data-out="${key}"]`).forEach((o) => {
        o.textContent = text;
        /** @type {HTMLElement} */ (o).hidden = text === "" && o.hasAttribute("data-hide-empty");
      });
    }
    def.dom?.(result, form, values);
    if (!animate && ready) announce();

    const chart = def.chart?.(result, values);
    if (chartBox && chart) {
      renderGrowthChart(chartBox, chart.rows, { ...chart, animate });
      if (tableBody) {
        tableBody.innerHTML = chart.rows
          .map(
            (r) =>
              `<tr><td>${r.year}</td><td>${formatINR(r.invested)}</td><td>${formatINR(Math.max(0, r.value - r.invested))}</td><td>${formatINR(r.value)}</td>` +
              (typeof r.real === "number" ? `<td>${formatINR(r.real)}</td>` : "") +
              `</tr>`,
          )
          .join("");
      }
    }
  };

  for (const f of fields) {
    f.range?.addEventListener("input", () => {
      const v = f.range ? f.range.valueAsNumber : 0;
      values[f.key] = v;
      if (f.box) f.box.value = display[f.kind](v);
      paintRange(f, v);
      update();
    });

    f.box?.addEventListener("input", () => {
      const raw = parseAmount(f.box?.value ?? "");
      if (Number.isNaN(raw)) return;
      const v = clamp(raw, f.min, f.max);
      values[f.key] = v;
      if (f.range) f.range.value = String(v);
      paintRange(f, v);
      update();
    });
    // Tidy the typed number on blur: clamp it and add Indian digit grouping.
    f.box?.addEventListener("change", () => {
      const raw = parseAmount(f.box?.value ?? "");
      const v = Number.isNaN(raw) ? values[f.key] : clamp(raw, f.min, f.max);
      values[f.key] = v;
      if (f.box) f.box.value = display[f.kind](v);
      if (f.range) f.range.value = String(v);
      paintRange(f, v);
      update();
    });

    // − / + stepper buttons.
    f.root.querySelectorAll("[data-step]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const step = Number(/** @type {HTMLElement} */ (btn).dataset.step);
        const v = clamp(values[f.key] + step, f.min, f.max);
        values[f.key] = v;
        if (f.box) f.box.value = display[f.kind](v);
        if (f.range) f.range.value = String(v);
        paintRange(f, v);
        update();
      });
    });
  }

  update();
  ready = true;
  // One orchestrated moment: the bars grow in the first time the chart is seen.
  if (chartBox) {
    onceVisible(chartBox, () => {
      if (hasAnimated) return;
      hasAnimated = true;
      update(true);
    }, { threshold: 0.35 });
  }
  return { update };
}
