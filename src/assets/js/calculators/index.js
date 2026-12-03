// @ts-check
// Calculators page: six calculators in tabs (the income tax page uses this script too, without tabs). The URL hash picks the tab
// (calculators.html#education), so the home page goal cards can deep-link.
import { bindCalculator } from "./ui.js";
import { calculators } from "./definitions.js";

document.querySelectorAll("[data-calc]").forEach((node) => {
  const form = /** @type {HTMLElement} */ (node);
  const def = calculators[form.dataset.calc ?? ""];
  if (def) bindCalculator(form, def);
});

const tablist = document.querySelector("[data-tabs]");
if (tablist) {
  const tabs = /** @type {HTMLButtonElement[]} */ ([...tablist.querySelectorAll("[role=tab]")]);
  const panels = tabs.map((t) => /** @type {HTMLElement} */ (document.getElementById(t.getAttribute("aria-controls") ?? "")));

  const select = (/** @type {number} */ index, /** @type {{ focus?: boolean, updateHash?: boolean }} */ opts = {}) => {
    tabs.forEach((tab, i) => {
      const on = i === index;
      tab.setAttribute("aria-selected", String(on));
      tab.tabIndex = on ? 0 : -1;
      panels[i].hidden = !on;
    });
    if (opts.focus) tabs[index].focus();
    if (opts.updateHash) history.replaceState(null, "", `#${tabs[index].dataset.slug}`);
  };

  const fromHash = () => {
    const slug = location.hash.replace("#", "");
    const i = tabs.findIndex((t) => t.dataset.slug === slug);
    if (i >= 0) {
      select(i);
      // Bring the calculator into view when arriving from a deep link.
      document.getElementById("calculator-tabs")?.scrollIntoView({ block: "start" });
    }
  };

  tabs.forEach((tab, i) => {
    tab.addEventListener("click", () => select(i, { updateHash: true }));
    tab.addEventListener("keydown", (e) => {
      const keys = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };
      if (e.key in keys) {
        e.preventDefault();
        select((i + keys[/** @type {keyof typeof keys} */ (e.key)] + tabs.length) % tabs.length, { focus: true, updateHash: true });
      } else if (e.key === "Home" || e.key === "End") {
        e.preventDefault();
        select(e.key === "Home" ? 0 : tabs.length - 1, { focus: true, updateHash: true });
      }
    });
  });

  fromHash();
  window.addEventListener("hashchange", fromHash);
}
