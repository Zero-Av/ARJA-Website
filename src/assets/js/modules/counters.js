// @ts-check
import { onceVisible, prefersReducedMotion, easeOutCubic } from "./motion.js";

/**
 * Numbers count up once when they scroll into view. The final value is already in the HTML.
 * Decimals are kept as written: data-count-to="400.12" counts 0.00 -> 400.12.
 */
export function initCounters() {
  document.querySelectorAll("[data-count-to]").forEach((node) => {
    const el = /** @type {HTMLElement} */ (node);
    const raw = el.dataset.countTo ?? "";
    const target = Number(raw);
    if (!Number.isFinite(target) || prefersReducedMotion()) return;
    const decimals = (raw.split(".")[1] ?? "").length;
    const suffix = el.dataset.countSuffix ?? "";
    const show = (/** @type {number} */ v) => `${v.toFixed(decimals)}${suffix}`;
    const duration = 1200;
    el.textContent = show(0);
    onceVisible(el, () => {
      const start = performance.now();
      const tick = (/** @type {number} */ now) => {
        const t = Math.min(1, (now - start) / duration);
        el.textContent = t < 1 ? show(easeOutCubic(t) * target) : `${raw}${suffix}`;
        if (t < 1) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }, { threshold: 0.6 });
  });
}
