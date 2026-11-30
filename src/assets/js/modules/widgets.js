// @ts-check
import { prefersReducedMotion } from "./motion.js";

/** AMC marquee: constant speed whatever the list length; paused while off screen. */
export function initMarquee() {
  document.querySelectorAll("[data-marquee]").forEach((node) => {
    const el = /** @type {HTMLElement} */ (node);
    const track = /** @type {HTMLElement | null} */ (el.querySelector(".marquee__track"));
    if (!track) return;
    const pxPerSecond = 38;
    const setDuration = () => {
      const seconds = track.scrollWidth / 2 / pxPerSecond;
      el.style.setProperty("--marquee-duration", `${Math.max(30, seconds)}s`);
    };
    setDuration();
    window.addEventListener("resize", setDuration, { passive: true });
    if ("IntersectionObserver" in window) {
      new IntersectionObserver(([entry]) => el.classList.toggle("is-paused", !entry.isIntersecting)).observe(el);
    }
  });
}

/** Testimonial strip on phones: dots follow the swipe position. */
export function initQuoteDots() {
  document.querySelectorAll("[data-quotes]").forEach((node) => {
    const list = /** @type {HTMLElement} */ (node);
    const dots = list.parentElement?.querySelectorAll("[data-quotes-dots] span");
    if (!dots?.length) return;
    let ticking = false;
    list.addEventListener(
      "scroll",
      () => {
        if (ticking) return;
        ticking = true;
        requestAnimationFrame(() => {
          const first = /** @type {HTMLElement | null} */ (list.firstElementChild);
          const step = first ? first.offsetWidth + 16 : list.clientWidth;
          const max = list.scrollWidth - list.clientWidth;
          const index = list.scrollLeft >= max - 4 ? dots.length - 1 : Math.round(list.scrollLeft / step);
          dots.forEach((d, i) => d.classList.toggle("is-active", i === index));
          ticking = false;
        });
      },
      { passive: true },
    );
  });
}

/** WhatsApp button: three soft pulses after a few seconds; lifts clear of the footer's last line. */
export function initWhatsApp() {
  const btn = document.querySelector("[data-wa]");
  if (!btn) return;
  if (!prefersReducedMotion()) {
    window.setTimeout(() => {
      btn.classList.add("is-pulsing");
      btn.addEventListener("animationend", () => btn.classList.remove("is-pulsing"), { once: true });
    }, 4000);
  }
  const footerEnd = document.querySelector(".footer-bottom");
  if (footerEnd && "IntersectionObserver" in window) {
    new IntersectionObserver(([entry]) => btn.classList.toggle("is-raised", entry.isIntersecting)).observe(footerEnd);
  }
}
