// @ts-check
// Fund Returns page. Reads fund-data/funds.json, which fund-data-job/update_fund_data.py rewrites
// on the hosting each day after AMFI publishes NAVs, and shows one SEBI category at a time: a
// sortable table with the category average, and a side-by-side view of up to 4 funds.

/**
 * @typedef {{ code: string, name: string, amc: number, cat: number, nav: number, date: string,
 *   ret: (number|null)[], ter: number|null, risk: string|null, benchmark: string|null,
 *   aum: number|null, was?: string, dup?: boolean }} Fund
 * @typedef {{ id: string, group: string, name: string, count: number }} Category
 * @typedef {{ navDate: string, updatedAt: string, categories: Category[], amcs: string[],
 *   funds: Fund[] }} FundData
 */

const MAX_PICK = 4;
const STALE_AFTER_DAYS = 4; // weekends and holidays bring no new NAVs; a longer gap means the job stopped
const PERIODS = ["1 month", "6 months", "1 year", "3 years", "5 years"]; // same order as fund.ret
const SORT_LABELS = ["1-month", "6-month", "1-year", "3-year", "5-year"];
const DEFAULT_CATEGORY = "large-cap-fund";

const navFormat = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 4 });
const croreFormat = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
const NA = '<span aria-hidden="true">–</span><span class="sr-only">not available</span>';

/** @param {string} text */
const esc = (text) =>
  String(text).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);

/** "2026-12-08" -> "8 Dec 2026" */
const shortDate = (/** @type {string} */ iso) =>
  new Date(`${iso.slice(0, 10)}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

/** @param {number|null} v */
function pct(v) {
  if (v == null) return NA;
  const text = `${Math.abs(v).toFixed(2)}%`;
  return v < 0 ? `<span class="is-neg">−${text}</span>` : text;
}

/** Sort value of a fund for a column key: "name", "ter", "aum" or "r0".."r4" (a return period). */
function valueOf(/** @type {Fund} */ f, /** @type {string} */ key) {
  if (key === "name") return f.name.toLowerCase();
  if (key === "ter") return f.ter;
  if (key === "aum") return f.aum;
  return f.ret[Number(key.slice(1))];
}

/** Natural direction for each column: highest return and biggest fund first, cheapest first, A to Z. */
const defaultDir = (/** @type {string} */ key) => (key === "ter" || key === "name" ? 1 : -1);

/** Comparator that keeps funds without a value at the bottom whichever way the column is sorted. */
function comparator(/** @type {string} */ key, /** @type {number} */ dir) {
  return (/** @type {Fund} */ a, /** @type {Fund} */ b) => {
    const x = valueOf(a, key);
    const y = valueOf(b, key);
    if (x == null || y == null) return x == null && y == null ? a.name.localeCompare(b.name) : x == null ? 1 : -1;
    return (x < y ? -1 : x > y ? 1 : 0) * dir || a.name.localeCompare(b.name);
  };
}

const root = /** @type {HTMLElement | null} */ (document.querySelector("[data-fund-returns]"));
if (root) start(root);

/** @param {HTMLElement} root */
function start(root) {
  const $ = (/** @type {string} */ sel) => /** @type {HTMLElement} */ (document.querySelector(sel));
  const ui = {
    category: /** @type {HTMLSelectElement} */ ($("#fr-category")),
    amc: /** @type {HTMLSelectElement} */ ($("#fr-amc")),
    search: /** @type {HTMLInputElement} */ ($("#fr-search")),
    asof: $("[data-fr-asof]"),
    status: $("[data-fr-status]"),
    wrap: $("[data-fr-wrap]"),
    caption: $("[data-fr-caption]"),
    head: $("[data-fr-head]"),
    avg: $("[data-fr-avg]"),
    rows: $("[data-fr-rows]"),
    other: $("[data-fr-other]"),
    bar: $("[data-fr-bar]"),
    barText: $("[data-fr-bar-text]"),
    open: /** @type {HTMLButtonElement} */ ($("[data-fr-open]")),
    clear: $("[data-fr-clear]"),
    dialog: /** @type {HTMLDialogElement} */ ($("[data-fr-dialog]")),
    compare: $("[data-fr-compare]"),
  };

  /** @type {FundData} */ let data;
  /** @type {Fund[][]} */ let byCategory = [];
  const state = { cat: 0, amc: "", query: "", sort: "r2", dir: -1, /** @type {string[]} */ picked: [] };

  fetch(root.dataset.src ?? "", { cache: "no-cache" }) // revalidate: the file changes every day
    .then((r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    })
    .then((/** @type {FundData} */ json) => {
      data = json;
      setUp();
    })
    .catch(() => {
      ui.status.textContent = "Fund data isn't available right now. Please try again later, or contact us for the latest figures.";
      ui.status.classList.add("is-error");
    });

  function setUp() {
    byCategory = data.categories.map(() => []);
    data.funds.forEach((f) => byCategory[f.cat]?.push(f));

    let html = "";
    let group = "";
    data.categories.forEach((c, i) => {
      if (c.group !== group) {
        html += `${group ? "</optgroup>" : ""}<optgroup label="${esc(c.group)}">`;
        group = c.group;
      }
      html += `<option value="${i}">${esc(c.name)} (${c.count})</option>`;
    });
    ui.category.innerHTML = `${html}</optgroup>`;
    [ui.category, ui.amc, ui.search].forEach((el) => (el.disabled = false));

    const age = (Date.now() - new Date(`${data.navDate}T00:00:00`).getTime()) / 864e5;
    ui.asof.innerHTML =
      `NAV as on <strong>${shortDate(data.navDate)}</strong><span class="fr-asof__src">Source: AMFI</span>` +
      (age > STALE_AFTER_DAYS + 1 ? '<span class="fr-asof__late">The daily update looks delayed.</span>' : "");

    ui.category.addEventListener("change", () => selectCategory(Number(ui.category.value), true));
    ui.amc.addEventListener("change", () => {
      state.amc = ui.amc.value;
      render();
    });
    let timer = 0;
    ui.search.addEventListener("input", () => {
      clearTimeout(timer);
      timer = window.setTimeout(() => {
        state.query = ui.search.value.trim();
        render();
      }, 150);
    });
    ui.head.addEventListener("click", (e) => {
      const button = /** @type {HTMLElement} */ (e.target).closest("[data-sort]");
      if (!(button instanceof HTMLElement)) return;
      const key = button.dataset.sort ?? "r2";
      state.dir = key === state.sort ? -state.dir : defaultDir(key);
      state.sort = key;
      render();
    });
    ui.rows.addEventListener("change", (e) => {
      const box = /** @type {HTMLInputElement} */ (e.target);
      if (box.dataset.code) togglePick(box.dataset.code, box.checked);
    });
    ui.other.addEventListener("click", (e) => {
      const button = /** @type {HTMLElement} */ (e.target).closest("[data-cat]");
      if (button instanceof HTMLElement) selectCategory(Number(button.dataset.cat), true);
    });
    ui.open.addEventListener("click", openCompare);
    ui.clear.addEventListener("click", () => {
      state.picked = [];
      render();
    });
    ui.compare.addEventListener("click", (e) => {
      const button = /** @type {HTMLElement} */ (e.target).closest("[data-unpick]");
      if (!(button instanceof HTMLElement)) return;
      togglePick(button.dataset.unpick ?? "", false);
      if (state.picked.length) renderCompare();
      else ui.dialog.close();
    });
    $("[data-fr-close]").addEventListener("click", () => ui.dialog.close());
    ui.dialog.addEventListener("click", (e) => {
      if (e.target === ui.dialog) ui.dialog.close(); // a click on the backdrop
    });
    window.addEventListener("hashchange", fromHash);

    ui.wrap.hidden = false;
    if (!fromHash()) selectCategory(Math.max(0, data.categories.findIndex((c) => c.id === DEFAULT_CATEGORY)), false);
  }

  /** Open the category named in the address (fund-returns.html#mid-cap-fund). */
  function fromHash() {
    const i = data.categories.findIndex((c) => c.id === location.hash.slice(1));
    if (i < 0) return false;
    selectCategory(i, false);
    return true;
  }

  function selectCategory(/** @type {number} */ i, /** @type {boolean} */ updateHash) {
    state.cat = i;
    ui.category.value = String(i);
    if (updateHash) history.replaceState(null, "", `#${data.categories[i].id}`);
    // Fund houses with funds in this category, keeping the chosen one if it has any.
    const counts = new Map();
    byCategory[i].forEach((f) => counts.set(f.amc, (counts.get(f.amc) ?? 0) + 1));
    const amcs = [...counts.keys()].sort((a, b) => data.amcs[a].localeCompare(data.amcs[b]));
    if (!counts.has(Number(state.amc))) state.amc = "";
    ui.amc.innerHTML =
      '<option value="">All fund houses</option>' +
      amcs.map((a) => `<option value="${a}">${esc(data.amcs[a])} (${counts.get(a)})</option>`).join("");
    ui.amc.value = state.amc;
    render();
  }

  /** Every word typed must appear in the fund's name, former name or fund house. */
  function matcher() {
    const words = state.query.toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return null;
    return (/** @type {Fund} */ f) => {
      const text = `${f.name} ${f.was ?? ""} ${data.amcs[f.amc]}`.toLowerCase();
      return words.every((w) => text.includes(w));
    };
  }

  function render() {
    const category = data.categories[state.cat];
    const sorted = [...byCategory[state.cat]].sort(comparator(state.sort, state.dir));

    // Place in the whole category for the sorted column (equal values share a place).
    /** @type {Map<string, number>} */ const place = new Map();
    if (state.sort !== "name") {
      let last = /** @type {number|null} */ (null);
      let rank = 0;
      sorted.forEach((f, i) => {
        const v = /** @type {number|null} */ (valueOf(f, state.sort));
        if (v == null) return;
        if (v !== last) rank = i + 1;
        last = v;
        place.set(f.code, rank);
      });
    }

    const match = matcher();
    const shown = sorted.filter((f) => (!state.amc || f.amc === Number(state.amc)) && (!match || match(f)));
    const full = state.picked.length >= MAX_PICK;

    ui.rows.innerHTML = shown
      .map((f) => {
        const picked = state.picked.includes(f.code);
        // The fund house goes under the name only when the name doesn't already start with it
        // ("PPFAS" under "Parag Parikh Flexi Cap Fund", not "HDFC" under "HDFC Large Cap Fund").
        const amc = data.amcs[f.amc];
        const named = f.name.toLowerCase().startsWith(amc.split(" ")[0].toLowerCase());
        const meta = [named ? "" : esc(amc), f.was ? `formerly ${esc(f.was)}` : ""].filter(Boolean).join(" · ");
        const cells = f.ret
          .map((v, i) => `<td class="fr-num${state.sort === `r${i}` ? " is-sorted" : ""}">${pct(v)}</td>`)
          .join("");
        return `<tr${picked ? ' class="is-picked"' : ""}>
<th scope="row" class="fr-col-fund"><div class="fr-fund">
<input class="fr-pick" type="checkbox" data-code="${f.code}" aria-label="Compare ${esc(f.name)}"${picked ? " checked" : ""}${full && !picked ? " disabled" : ""}>
<span class="fr-place">${place.get(f.code) ?? ""}</span>
<span class="fr-fund__name">${esc(f.name)}${f.dup ? ` <span class="fr-fund__meta">(scheme code ${f.code})</span>` : ""}</span>
${meta ? `<span class="fr-fund__meta">${meta}</span>` : ""}</div></th>
<td class="fr-num">${navFormat.format(f.nav)}${f.date !== data.navDate ? `<span class="fr-fund__meta">${shortDate(f.date)}</span>` : ""}</td>${cells}
<td class="fr-num${state.sort === "ter" ? " is-sorted" : ""}">${f.ter == null ? NA : `${f.ter.toFixed(2)}%`}</td>
<td class="fr-num${state.sort === "aum" ? " is-sorted" : ""}">${f.aum == null ? NA : croreFormat.format(f.aum)}</td>
<td class="fr-risk">${f.risk ? esc(f.risk) : NA}</td></tr>`;
      })
      .join("");

    // Category average (all funds in the category, whatever the filters).
    const all = byCategory[state.cat];
    const mean = (/** @type {(f: Fund) => number|null} */ get) => {
      const values = all.map(get).filter((v) => v != null);
      return values.length ? values.reduce((s, v) => s + /** @type {number} */ (v), 0) / values.length : null;
    };
    const avgTer = mean((f) => f.ter);
    ui.avg.innerHTML = `<tr><th scope="row" class="fr-col-fund"><div class="fr-fund"><span class="fr-fund__name">Category average <span class="fr-fund__count">(${all.length} funds)</span></span></div></th>
<td class="fr-num"></td>${PERIODS.map((_, i) => `<td class="fr-num">${pct(mean((f) => f.ret[i]))}</td>`).join("")}
<td class="fr-num">${avgTer == null ? NA : `${avgTer.toFixed(2)}%`}</td><td class="fr-num"></td><td></td></tr>`;

    // Sort state on the column headings.
    ui.head.querySelectorAll("th[data-key]").forEach((th) => {
      const key = /** @type {HTMLElement} */ (th).dataset.key;
      if (key === state.sort) th.setAttribute("aria-sort", state.dir > 0 ? "ascending" : "descending");
      else th.removeAttribute("aria-sort");
    });

    const sortLabel =
      state.sort === "name" ? "fund name" : state.sort === "ter" ? "expense ratio" : state.sort === "aum" ? "fund size" : `${SORT_LABELS[Number(state.sort.slice(1))]} return`;
    const order = state.sort === "name" ? (state.dir > 0 ? "A to Z" : "Z to A") : state.dir > 0 ? "lowest first" : "highest first";
    ui.caption.textContent = `${category.name}: ${shown.length} of ${all.length} funds, sorted by ${sortLabel}, ${order}`;
    ui.status.classList.remove("is-error");
    ui.status.textContent =
      shown.length === all.length
        ? `${category.name}: ${all.length} funds, sorted by ${sortLabel}, ${order}.`
        : shown.length
          ? `${category.name}: showing ${shown.length} of ${all.length} funds, sorted by ${sortLabel}, ${order}.`
          : `${category.name}: no funds match. Try another fund house or search.`;

    // Searching: say where else the words match.
    if (match) {
      const counts = new Map();
      data.funds.forEach((f) => {
        if (f.cat !== state.cat && match(f)) counts.set(f.cat, (counts.get(f.cat) ?? 0) + 1);
      });
      ui.other.hidden = counts.size === 0;
      ui.other.innerHTML = counts.size
        ? `<span>Also found in:</span>${[...counts]
            .slice(0, 10)
            .map(([c, n]) => `<button class="fr-chip" type="button" data-cat="${c}">${esc(data.categories[c].name)} (${n})</button>`)
            .join("")}`
        : "";
    } else {
      ui.other.hidden = true;
    }

    renderBar();
  }

  function togglePick(/** @type {string} */ code, /** @type {boolean} */ on) {
    state.picked = state.picked.filter((c) => c !== code);
    if (on && state.picked.length < MAX_PICK) state.picked.push(code);
    render();
  }

  function renderBar() {
    const n = state.picked.length;
    ui.bar.hidden = n === 0;
    ui.open.disabled = n < 2;
    ui.barText.textContent =
      n === 1 ? "1 fund ticked. Tick another to compare." : n >= MAX_PICK ? `${n} funds ticked (the most you can compare).` : `${n} funds ticked.`;
  }

  function openCompare() {
    renderCompare();
    if (typeof ui.dialog.showModal === "function") ui.dialog.showModal();
    else ui.dialog.setAttribute("open", "");
  }

  function renderCompare() {
    const funds = state.picked.map((code) => /** @type {Fund} */ (data.funds.find((f) => f.code === code))).filter(Boolean);
    const sameCategory = funds.every((f) => f.cat === funds[0].cat);
    const categoryFunds = byCategory[funds[0].cat];

    /** Mark the best value in a row ("Highest" return, "Lowest" cost) when at least two funds have one. */
    const best = (/** @type {(number|null)[]} */ values, /** @type {number} */ dir) => {
      const present = values.filter((v) => v != null);
      if (present.length < 2) return null;
      return dir > 0 ? Math.max(.../** @type {number[]} */ (present)) : Math.min(.../** @type {number[]} */ (present));
    };
    const row = (/** @type {string} */ label, /** @type {string[]} */ cells, extra = "") =>
      `<tr><th scope="row">${label}</th>${cells.map((c) => `<td>${c}</td>`).join("")}${sameCategory ? `<td class="fr-compare__avg">${extra}</td>` : ""}</tr>`;
    const mark = (/** @type {string} */ html, /** @type {boolean} */ on, /** @type {string} */ word) =>
      on ? `${html} <span class="fr-best">${word}</span>` : html;

    const returnRows = PERIODS.map((label, i) => {
      const values = funds.map((f) => f.ret[i]);
      const top = best(values, 1);
      const avgValues = categoryFunds.map((f) => f.ret[i]).filter((v) => v != null);
      const avg = avgValues.length ? avgValues.reduce((s, v) => s + /** @type {number} */ (v), 0) / avgValues.length : null;
      return row(label, values.map((v) => mark(pct(v), v != null && v === top, "Highest")), pct(avg));
    }).join("");
    const ters = funds.map((f) => f.ter);
    const cheapest = best(ters, -1);
    const categoryTers = categoryFunds.map((f) => f.ter).filter((v) => v != null);
    const avgTer = categoryTers.length ? categoryTers.reduce((s, v) => s + /** @type {number} */ (v), 0) / categoryTers.length : null;

    ui.compare.innerHTML = `<table class="fr-compare">
<caption class="sr-only">The ticked funds side by side</caption>
<thead><tr><th scope="col"><span class="sr-only">Detail</span></th>${funds
      .map(
        (f) => `<th scope="col"><span class="fr-compare__name">${esc(f.name)}</span>
<button class="fr-compare__remove" type="button" data-unpick="${f.code}">Remove<span class="sr-only"> ${esc(f.name)}</span></button></th>`,
      )
      .join("")}${sameCategory ? '<th scope="col" class="fr-compare__avg">Category average</th>' : ""}</tr></thead>
<tbody>
${row("Fund house", funds.map((f) => esc(data.amcs[f.amc])))}
${row("Category", funds.map((f) => esc(data.categories[f.cat].name)), esc(data.categories[funds[0].cat].name))}
${row("NAV (₹)", funds.map((f) => `${navFormat.format(f.nav)} <span class="fr-fund__meta">${shortDate(f.date)}</span>`))}
${returnRows}
${row("Expense ratio", ters.map((v) => mark(v == null ? NA : `${v.toFixed(2)}%`, v != null && v === cheapest, "Lowest")), avgTer == null ? NA : `${avgTer.toFixed(2)}%`)}
${row("Fund size (₹ cr)", funds.map((f) => (f.aum == null ? NA : croreFormat.format(f.aum))))}
${row("Risk level", funds.map((f) => (f.risk ? esc(f.risk) : NA)))}
${row("Benchmark", funds.map((f) => (f.benchmark ? esc(f.benchmark) : NA)))}
</tbody></table>`;
  }
}
