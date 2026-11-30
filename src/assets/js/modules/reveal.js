// @ts-check
/**
 * Scroll reveals. Each [data-reveal] element rises into place once.
 * Inside a [data-reveal-group], items get shrinking delays (0, 70, 125, 165, 190 ms...)
 * so a row of cards reads as one wave, not a metronome. Total stays under ~300 ms.
 */
const GAPS = [70, 55, 40, 25];

export function initReveal() {
  const items = document.querySelectorAll("[data-reveal]");
  if (!items.length) return;

  document.querySelectorAll("[data-reveal-group]").forEach((group) => {
    let delay = 0;
    group.querySelectorAll(":scope > [data-reveal], :scope > * > [data-reveal]").forEach((el, i) => {
      if (i > 0) delay += GAPS[Math.min(i - 1, GAPS.length - 1)] ?? 20;
      /** @type {HTMLElement} */ (el).style.setProperty("--d", `${Math.min(delay, 300)}ms`);
    });
  });

  if (!("IntersectionObserver" in window)) {
    items.forEach((el) => el.classList.add("is-visible"));
    return;
  }

  const io = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add("is-visible");
        io.unobserve(entry.target);
      }
    },
    { threshold: 0.12, rootMargin: "0px 0px -6% 0px" },
  );
  items.forEach((el) => io.observe(el));
}
