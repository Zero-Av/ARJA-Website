// @ts-check
import { prefersReducedMotion } from "./motion.js";

/** Solid header with a shadow once the page scrolls. */
function initScrollState() {
  const header = document.querySelector("[data-header]");
  if (!header) return;
  let ticking = false;
  const update = () => {
    header.classList.toggle("is-scrolled", window.scrollY > 40);
    ticking = false;
  };
  window.addEventListener(
    "scroll",
    () => {
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(update);
      }
    },
    { passive: true },
  );
  update();
}

/** "More" dropdown: click or hover (real pointers only), Escape and outside click close it. */
function initDropdown() {
  const root = document.querySelector("[data-dropdown]");
  if (!root) return;
  const toggle = /** @type {HTMLButtonElement} */ (root.querySelector("[data-dropdown-toggle]"));
  const menu = /** @type {HTMLElement} */ (root.querySelector("[data-dropdown-menu]"));
  /** @type {number | undefined} */
  let hoverTimer;

  const setOpen = (/** @type {boolean} */ open) => {
    toggle.setAttribute("aria-expanded", String(open));
    menu.classList.toggle("is-open", open);
  };
  const isOpen = () => toggle.getAttribute("aria-expanded") === "true";

  toggle.addEventListener("click", () => setOpen(!isOpen()));

  const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)");
  root.addEventListener("pointerenter", (e) => {
    if (e.pointerType !== "mouse" || !finePointer.matches) return;
    clearTimeout(hoverTimer);
    setOpen(true);
  });
  root.addEventListener("pointerleave", (e) => {
    if (e.pointerType !== "mouse") return;
    hoverTimer = window.setTimeout(() => setOpen(false), 160);
  });

  document.addEventListener("click", (e) => {
    if (isOpen() && !root.contains(/** @type {Node} */ (e.target))) setOpen(false);
  });
  root.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && isOpen()) {
      setOpen(false);
      toggle.focus();
    }
  });
  root.addEventListener("focusout", (e) => {
    if (!root.contains(/** @type {Node | null} */ (e.relatedTarget))) setOpen(false);
  });
}

/** Mobile menu: a modal <dialog> that slides in from the right. */
function initDrawer() {
  const drawer = /** @type {HTMLDialogElement | null} */ (document.querySelector("[data-drawer]"));
  const openBtn = document.querySelector("[data-menu-open]");
  if (!drawer || !openBtn || typeof drawer.showModal !== "function") return;
  const closeBtn = drawer.querySelector("[data-menu-close]");
  /** @type {number | undefined} */
  let closeTimer;

  const open = () => {
    clearTimeout(closeTimer);
    drawer.classList.remove("is-closing");
    drawer.showModal();
    document.documentElement.style.overflow = "hidden";
    openBtn.setAttribute("aria-expanded", "true");
    // Flush styles so the off-screen start position is committed, then transition in.
    void drawer.offsetWidth;
    drawer.classList.add("is-open");
  };

  const close = () => {
    if (!drawer.open) return;
    drawer.classList.remove("is-open");
    drawer.classList.add("is-closing");
    openBtn.setAttribute("aria-expanded", "false");
    const finish = () => {
      clearTimeout(closeTimer);
      drawer.removeEventListener("transitionend", onEnd);
      drawer.classList.remove("is-closing");
      if (drawer.open) drawer.close();
      document.documentElement.style.overflow = "";
    };
    const onEnd = (/** @type {TransitionEvent} */ e) => {
      if (e.target === drawer) finish();
    };
    drawer.addEventListener("transitionend", onEnd);
    closeTimer = window.setTimeout(finish, prefersReducedMotion() ? 0 : 300);
  };

  openBtn.addEventListener("click", open);
  closeBtn?.addEventListener("click", close);
  // Escape: run the animated close instead of the instant default.
  drawer.addEventListener("cancel", (e) => {
    e.preventDefault();
    close();
  });
  // A click on the dimmed backdrop lands on the dialog element itself.
  drawer.addEventListener("click", (e) => {
    if (e.target === drawer) close();
  });
  // Close before following an in-page link.
  drawer.querySelectorAll("a[href^='#']").forEach((a) => a.addEventListener("click", close));
  // If the window grows past the mobile breakpoint, put the page back.
  window.matchMedia("(min-width: 68.75rem)").addEventListener("change", (e) => {
    if (e.matches) close();
  });
}

export function initHeader() {
  initScrollState();
  initDropdown();
  initDrawer();
}
