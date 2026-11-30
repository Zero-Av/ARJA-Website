// @ts-check
// Home page: the compact calculator beside the investment jar photo,
// with a switch between a monthly SIP and a one-time lump sum.
import { bindCalculator } from "./calculators/ui.js";
import { calculators } from "./calculators/definitions.js";

document.querySelectorAll(".calc--home [data-calc]").forEach((node) => {
  const el = /** @type {HTMLElement} */ (node);
  const def = calculators[el.dataset.calc ?? ""];
  if (def) bindCalculator(el, def);
});

// SIP / Lump sum switch (tabs pattern: arrow keys move between the two).
const tabs = /** @type {HTMLButtonElement[]} */ ([...document.querySelectorAll("[data-mode-tabs] [role=tab]")]);
const panels = tabs.map((t) => /** @type {HTMLElement} */ (document.getElementById(t.getAttribute("aria-controls") ?? "")));

const select = (/** @type {number} */ index, focus = false) => {
  tabs.forEach((tab, i) => {
    const on = i === index;
    tab.setAttribute("aria-selected", String(on));
    tab.tabIndex = on ? 0 : -1;
    panels[i].hidden = !on;
    // Each mode has its own year-by-year table below the card.
    const table = document.getElementById(panels[i].dataset.table ?? "");
    if (table) table.hidden = !on;
  });
  if (focus) tabs[index].focus();
};

tabs.forEach((tab, i) => {
  tab.addEventListener("click", () => select(i));
  tab.addEventListener("keydown", (e) => {
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      select((i + (e.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length, true);
    }
  });
});
