// @ts-check
/** True when the visitor has asked the OS for less motion. Re-read each call so a change applies live. */
export const prefersReducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Strong ease-out (matches --ease-out in CSS), for JS-driven tweens. */
export const easeOutCubic = (/** @type {number} */ t) => 1 - Math.pow(1 - t, 3);

/**
 * Run `fn` once when `el` scrolls into view.
 * @param {Element} el
 * @param {() => void} fn
 * @param {IntersectionObserverInit} [options]
 */
export function onceVisible(el, fn, options = { threshold: 0.2 }) {
  if (!("IntersectionObserver" in window)) return fn();
  const io = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (entry.isIntersecting) {
        io.disconnect();
        fn();
      }
    }
  }, options);
  io.observe(el);
}
