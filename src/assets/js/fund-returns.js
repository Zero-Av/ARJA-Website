// @ts-check
// Fund Returns page. Reads fund-data/funds.json, which fund-data-job/update_fund_data.py rewrites
// on the hosting each day after AMFI publishes NAVs, and shows one SEBI category at a time (or, for
// sectoral and thematic funds, one sector): a sortable table (or the same funds as ranked bars) with
// their average, and a side-by-side view of up to 4 funds with a chart of their returns.
import { renderReturnsChart } from "./fund-charts.js";
import { SECTORS, sectorOf, sectorName } from "./fund-sectors.js";

/**
 * @typedef {{ code: string, name: string, amc: number, cat: number, nav: number, date: string,
 *   ret: (number|null)[], ter: number|null, risk: string|null, benchmark: string|null,
 *   aum: number|null, was?: string, dup?: boolean, sector?: string }} Fund
 * @typedef {{ id: string, group: string, name: string, count: number }} Category
 * @typedef {{ navDate: string, updatedAt: string, categories: Category[], amcs: string[],
 *   funds: Fund[] }} FundData
 * @typedef {{ id: string, label: string, cats: number[] }} Tab
 */

// The type buttons above the table, in this order. Each takes the SEBI categories it matches;
// a category none of them takes (a new one from SEBI) goes under an "Other" button.
const SECTORAL = "sectoral-and-thematic-fund";
const TYPES = [
  { id: "equity", label: "Equity", has: (/** @type {Category} */ c) => c.group === "Equity" && c.id !== SECTORAL },
  { id: "sectoral", label: "Sectoral and thematic", has: (/** @type {Category} */ c) => c.id === SECTORAL },
  { id: "hybrid", label: "Hybrid", has: (/** @type {Category} */ c) => c.group === "Hybrid" },
  { id: "debt", label: "Debt", has: (/** @type {Category} */ c) => c.group === "Debt" },
  { id: "index", label: "Index funds", has: (/** @type {Category} */ c) => c.id.startsWith("index-fund") },
  { id: "fof", label: "Fund of funds", has: (/** @type {Category} */ c) => c.id.startsWith("fund-of-funds") },
  { id: "solution", label: "Solution oriented", has: (/** @type {Category} */ c) => c.group === "Solution oriented" },
  { id: "lifecycle", label: "Life cycle", has: (/** @type {Category} */ c) => c.group === "Life cycle" },
];

/** "Large Cap Fund" -> "Large Cap" on the category buttons (they sit under a type heading). */
const shortCategory = (/** @type {string} */ name) => name.replace(/\s+Funds?$/, "");

const MAX_PICK = 4;
const STALE_AFTER_DAYS = 4; // weekends and holidays bring no new NAVs; a longer gap means the job stopped
const PERIODS = ["1 month", "6 months", "1 year", "3 years", "5 years"]; // same order as fund.ret
const SORT_LABELS = ["1-month", "6-month", "1-year", "3-year", "5-year"];
const SHORT_PERIODS = ["1M", "6M", "1Y", "3Y", "5Y"];
const LONG_PERIODS = ["1-month return", "6-month return", "1-year return, per year", "3-year return, per year", "5-year return, per year"];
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

/** Mean of the values that exist, or null when none do. */
function average(/** @type {(number|null)[]} */ values) {
  const present = /** @type {number[]} */ (values.filter((v) => v != null));
  return present.length ? present.reduce((s, v) => s + v, 0) / present.length : null;
}

/** A figure as the chart rows show it: returns and expense ratio in %, fund size in crore. */
function metricText(/** @type {string} */ key, /** @type {number} */ v) {
  if (key === "aum") return `${croreFormat.format(v)} cr`;
  if (key === "ter") return `${v.toFixed(2)}%`;
  return pct(v);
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
    types: $("[data-fr-types]"),
    subnav: $("[data-fr-subnav]"),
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
    view: $("[data-fr-view]"),
    chart: $("[data-fr-chart]"),
    metric: $("[data-fr-metric]"),
    chartKey: $("[data-fr-chart-key]"),
    rank: $("[data-fr-rank]"),
    chartNote: $("[data-fr-chart-note]"),
  };

  /** @type {FundData} */ let data;
  /** @type {Fund[][]} */ let byCategory = [];
  /** @type {Tab[]} */ let tabs = [];
  let sectoralCat = -1; // index of the sectoral/thematic category in data.categories
  /** @type {Map<string, number>} */ const lastCat = new Map(); // each type button reopens the category last seen in it
  let lastSector = "";
  const state = {
    cat: 0,
    sector: "", // sectoral/thematic only: a SECTORS id, or "" for all of them
    amc: "",
    query: "",
    sort: "r2",
    dir: -1,
    view: "table", // or "chart": the same funds as ranked bars
    /** @type {string[]} */ picked: [],
    // Each ticked fund keeps its colour (slot 0-3) until it is unticked, so the charts never
    // repaint a fund when another one is added or removed.
    /** @type {Map<string, number>} */ slots: new Map(),
  };
  const colorOf = (/** @type {string} */ code) => `frc-c${(state.slots.get(code) ?? 0) + 1}`;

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
    sectoralCat = data.categories.findIndex((c) => c.id === SECTORAL);
    byCategory[sectoralCat]?.forEach((f) => (f.sector = sectorOf(f.name, f.benchmark, data.amcs[f.amc])));

    const indexes = data.categories.map((_, i) => i);
    tabs = TYPES.map(({ id, label, has }) => ({ id, label, cats: indexes.filter((i) => has(data.categories[i])) })).filter((t) => t.cats.length);
    const taken = new Set(tabs.flatMap((t) => t.cats));
    const rest = indexes.filter((i) => !taken.has(i));
    if (rest.length) tabs.push({ id: "other", label: "Other", cats: rest });
    ui.types.innerHTML = tabs
      .map((t) => {
        const n = t.cats.reduce((sum, i) => sum + byCategory[i].length, 0);
        return `<button class="fr-type" type="button" data-tab="${t.id}" aria-pressed="false">${esc(t.label)}<span class="fr-type__n"><span class="sr-only">, </span>${n}<span class="sr-only"> fund${n === 1 ? "" : "s"}</span></span></button>`;
      })
      .join("");
    ui.types.hidden = false;
    [ui.amc, ui.search].forEach((el) => (el.disabled = false));

    const age = (Date.now() - new Date(`${data.navDate}T00:00:00`).getTime()) / 864e5;
    ui.asof.innerHTML =
      `NAV as on <strong>${shortDate(data.navDate)}</strong><span class="fr-asof__src">Source: AMFI</span>` +
      (age > STALE_AFTER_DAYS + 1 ? '<span class="fr-asof__late">The daily update looks delayed.</span>' : "");

    ui.types.addEventListener("click", (e) => {
      const button = /** @type {HTMLElement} */ (e.target).closest("[data-tab]");
      if (!(button instanceof HTMLElement)) return;
      const tab = tabs.find((t) => t.id === button.dataset.tab);
      if (!tab || tab.cats.includes(state.cat)) return;
      const cat = lastCat.get(tab.id) ?? tab.cats[0];
      selectCategory(cat, cat === sectoralCat ? lastSector : "", true);
    });
    ui.subnav.addEventListener("click", (e) => {
      const button = /** @type {HTMLElement} */ (e.target).closest("[data-cat], [data-sector]");
      if (!(button instanceof HTMLElement)) return;
      if (button.dataset.sector != null) selectCategory(state.cat, button.dataset.sector, true);
      else selectCategory(Number(button.dataset.cat), "", true);
    });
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
    const onTick = (/** @type {Event} */ e) => {
      const box = /** @type {HTMLInputElement} */ (e.target);
      if (box.dataset.code) togglePick(box.dataset.code, box.checked);
    };
    ui.rows.addEventListener("change", onTick);
    ui.rank.addEventListener("change", onTick);
    ui.view.addEventListener("click", (e) => {
      const button = /** @type {HTMLElement} */ (e.target).closest("[data-view]");
      if (!(button instanceof HTMLElement) || button.dataset.view === state.view) return;
      state.view = button.dataset.view === "chart" ? "chart" : "table";
      if (state.view === "chart" && state.sort === "name") [state.sort, state.dir] = ["r2", -1]; // bars need a figure
      render();
    });
    ui.metric.addEventListener("click", (e) => {
      const button = /** @type {HTMLElement} */ (e.target).closest("[data-metric]");
      if (!(button instanceof HTMLElement)) return;
      const key = button.dataset.metric ?? "r2";
      state.dir = key === state.sort ? -state.dir : defaultDir(key);
      state.sort = key;
      render();
    });
    ui.other.addEventListener("click", (e) => {
      const button = /** @type {HTMLElement} */ (e.target).closest("[data-cat]");
      if (button instanceof HTMLElement) selectCategory(Number(button.dataset.cat), button.dataset.sector ?? "", true);
    });
    ui.open.addEventListener("click", openCompare);
    ui.clear.addEventListener("click", () => {
      state.picked = [];
      state.slots.clear();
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

    ui.view.hidden = false;
    if (!fromHash()) selectCategory(Math.max(0, data.categories.findIndex((c) => c.id === DEFAULT_CATEGORY)), "", false);
  }

  /** Open the category named in the address (fund-returns.html#mid-cap-fund), and for sectoral and
      thematic funds the sector after a slash (#sectoral-and-thematic-fund/banking). */
  function fromHash() {
    const [id, sector = ""] = decodeURIComponent(location.hash.slice(1)).split("/");
    const i = data.categories.findIndex((c) => c.id === id);
    if (i < 0) return false;
    selectCategory(i, sector, false);
    return true;
  }

  /** The funds the table compares: the category, or the chosen sector of the sectoral category. */
  const peers = () => (state.sector ? byCategory[state.cat].filter((f) => f.sector === state.sector) : byCategory[state.cat]);
  const peerName = () => (state.sector ? sectorName(state.sector) : data.categories[state.cat].name);
  const averageName = () => (state.sector ? "Sector average" : "Category average");

  function selectCategory(/** @type {number} */ i, /** @type {string} */ sector, /** @type {boolean} */ updateHash) {
    state.cat = i;
    state.sector = i === sectoralCat && sectorName(sector) ? sector : "";
    const tab = tabs.find((t) => t.cats.includes(i)) ?? tabs[0];
    lastCat.set(tab.id, i);
    if (i === sectoralCat) lastSector = state.sector;
    if (updateHash) history.replaceState(null, "", `#${data.categories[i].id}${state.sector ? `/${state.sector}` : ""}`);
    renderTypes(tab);

    // Fund houses with funds in this category (or sector), keeping the chosen one if it has any.
    const counts = new Map();
    peers().forEach((f) => counts.set(f.amc, (counts.get(f.amc) ?? 0) + 1));
    const amcs = [...counts.keys()].sort((a, b) => data.amcs[a].localeCompare(data.amcs[b]));
    if (!counts.has(Number(state.amc))) state.amc = "";
    ui.amc.innerHTML =
      '<option value="">All fund houses</option>' +
      amcs.map((a) => `<option value="${a}">${esc(data.amcs[a])} (${counts.get(a)})</option>`).join("");
    ui.amc.value = state.amc;
    render();
  }

  /**
   * The pressed type button, and under it the buttons for its categories (none when it has only
   * one), or for sectoral and thematic funds one row of sectors and one of themes.
   * @param {Tab} tab
   */
  function renderTypes(tab) {
    // Phones: the rows of buttons scroll sideways, so bring the pressed one to the middle of its row.
    const centre = (/** @type {HTMLElement} */ row, /** @type {HTMLElement | null} */ b) => {
      if (!b || row.scrollWidth <= row.clientWidth) return;
      const at = b.getBoundingClientRect().left - row.getBoundingClientRect().left;
      row.scrollLeft = Math.max(0, row.scrollLeft + at - (row.clientWidth - b.offsetWidth) / 2);
    };
    ui.types.querySelectorAll("[data-tab]").forEach((node) => {
      const b = /** @type {HTMLElement} */ (node);
      b.setAttribute("aria-pressed", String(b.dataset.tab === tab.id));
    });
    centre(ui.types, ui.types.querySelector('[aria-pressed="true"]'));

    const option = (/** @type {string} */ attr, /** @type {string} */ label, /** @type {number} */ n, /** @type {boolean} */ on) =>
      `<button class="fr-opt" type="button" ${attr} aria-pressed="${on}">${esc(label)}<span class="fr-opt__n"><span class="sr-only">, </span>${n}<span class="sr-only"> fund${n === 1 ? "" : "s"}</span></span></button>`;
    const row = (/** @type {string} */ id, /** @type {string} */ label, /** @type {string} */ buttons) =>
      `<div class="fr-subnav__row"><span class="fr-subnav__label" id="${id}">${label}</span><div class="fr-subnav__opts" role="group" aria-labelledby="${id}">${buttons}</div></div>`;

    let html = "";
    if (state.cat === sectoralCat) {
      const counts = new Map();
      byCategory[sectoralCat].forEach((f) => counts.set(f.sector, (counts.get(f.sector) ?? 0) + 1));
      const kind = (/** @type {string} */ k) =>
        SECTORS.filter((s) => s.kind === k && counts.get(s.id))
          .map((s) => option(`data-sector="${s.id}"`, s.name, counts.get(s.id), state.sector === s.id))
          .join("");
      html =
        row("fr-sub-sector", "Sector", option('data-sector=""', "All", byCategory[sectoralCat].length, !state.sector) + kind("sector")) +
        row("fr-sub-theme", "Theme", kind("theme"));
    } else if (tab.cats.length > 1) {
      html = row(
        "fr-sub-cat",
        "Category",
        tab.cats.map((i) => option(`data-cat="${i}"`, shortCategory(data.categories[i].name), byCategory[i].length, i === state.cat)).join(""),
      );
    }
    ui.subnav.innerHTML = html;
    ui.subnav.hidden = !html;
    ui.subnav.querySelectorAll(".fr-subnav__opts").forEach((row) => centre(/** @type {HTMLElement} */ (row), row.querySelector('[aria-pressed="true"]')));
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
    const all = peers();
    const name = peerName();
    const sorted = [...all].sort(comparator(state.sort, state.dir));

    // Place in the whole category (or sector) for the sorted column (equal values share a place).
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
    const isChart = state.view === "chart";
    ui.wrap.hidden = isChart;
    ui.chart.hidden = !isChart;
    ui.view.querySelectorAll("[data-view]").forEach((b) => b.setAttribute("aria-pressed", String(/** @type {HTMLElement} */ (b).dataset.view === state.view)));
    if (isChart) renderChart(shown, place);
    else renderTable(shown, place);

    const sortLabel =
      state.sort === "name" ? "fund name" : state.sort === "ter" ? "expense ratio" : state.sort === "aum" ? "fund size" : `${SORT_LABELS[Number(state.sort.slice(1))]} return`;
    const order = state.sort === "name" ? (state.dir > 0 ? "A to Z" : "Z to A") : state.dir > 0 ? "lowest first" : "highest first";
    const funds = (/** @type {number} */ n) => `${n} fund${n === 1 ? "" : "s"}`;
    ui.caption.textContent = `${name}: ${shown.length} of ${funds(all.length)}, sorted by ${sortLabel}, ${order}`;
    ui.rank.setAttribute("aria-label", `${name}, ${sortLabel}, ${order}`);
    ui.status.classList.remove("is-error");
    ui.status.textContent =
      shown.length === all.length
        ? `${name}: ${funds(all.length)}, sorted by ${sortLabel}, ${order}.`
        : shown.length
          ? `${name}: showing ${shown.length} of ${funds(all.length)}, sorted by ${sortLabel}, ${order}.`
          : `${name}: no funds match. Try another fund house or search.`;

    // Searching: say where else the words match (other sectors first when a sector is chosen).
    if (match) {
      /** @type {Map<string, { cat: number, sector: string, n: number }>} */ const counts = new Map();
      data.funds.forEach((f) => {
        if (!match(f) || (f.cat === state.cat && (!state.sector || f.sector === state.sector))) return;
        const sector = f.cat === state.cat ? f.sector ?? "" : "";
        const key = `${f.cat}/${sector}`;
        const hit = counts.get(key) ?? { cat: f.cat, sector, n: 0 };
        hit.n += 1;
        counts.set(key, hit);
      });
      ui.other.hidden = counts.size === 0;
      ui.other.innerHTML = counts.size
        ? `<span>Also found in:</span>${[...counts.values()]
            // Other sectors first, in the order of the sector buttons, then other categories in SEBI's order.
            .sort((a, b) => (a.sector ? SECTORS.findIndex((s) => s.id === a.sector) : 100 + a.cat) - (b.sector ? SECTORS.findIndex((s) => s.id === b.sector) : 100 + b.cat))
            .slice(0, 12)
            .map(
              ({ cat, sector, n }) =>
                `<button class="fr-chip" type="button" data-cat="${cat}" data-sector="${sector}">${esc(sector ? sectorName(sector) : data.categories[cat].name)} (${n})</button>`,
            )
            .join("")}`
        : "";
    } else {
      ui.other.hidden = true;
    }

    renderBar();
  }

  /** Fund name with the fund house under it when the name doesn't already start with it
      ("PPFAS" under "Parag Parikh Flexi Cap Fund", not "HDFC" under "HDFC Large Cap Fund"). */
  function fundLabel(/** @type {Fund} */ f, /** @type {boolean} */ picked) {
    const amc = data.amcs[f.amc];
    const named = f.name.toLowerCase().startsWith(amc.split(" ")[0].toLowerCase());
    // All sectoral and thematic funds at once: each one's sector or theme under its name.
    const sector = f.sector && state.cat === sectoralCat && !state.sector ? esc(sectorName(f.sector)) : "";
    const meta = [sector, named ? "" : esc(amc), f.was ? `formerly ${esc(f.was)}` : ""].filter(Boolean).join(" · ");
    const swatch = picked ? `<i class="fr-swatch ${colorOf(f.code)}" aria-hidden="true"></i>` : "";
    return `<span class="fr-fund__name">${swatch}${esc(f.name)}${f.dup ? ` <span class="fr-fund__meta">(scheme code ${f.code})</span>` : ""}</span>
${meta ? `<span class="fr-fund__meta">${meta}</span>` : ""}`;
  }

  /** Tick box for comparing a fund (disabled once 4 are ticked, unless it is one of them). */
  function pickBox(/** @type {Fund} */ f, /** @type {boolean} */ picked) {
    const full = state.picked.length >= MAX_PICK;
    return `<input class="fr-pick" type="checkbox" data-code="${f.code}" aria-label="Compare ${esc(f.name)}"${picked ? " checked" : ""}${full && !picked ? " disabled" : ""}>`;
  }

  /**
   * Chart view: one row per fund with its figure for the chosen measure as a bar from zero, in the
   * same order as the table would be, and a line at the category average. Nothing ticked: every bar
   * in the first chart colour. Funds ticked: those keep their compare colours, the rest turn grey.
   * @param {Fund[]} shown @param {Map<string, number>} place
   */
  function renderChart(shown, place) {
    const key = state.sort;
    ui.metric.querySelectorAll("[data-metric]").forEach((node) => {
      const b = /** @type {HTMLElement} */ (node);
      const on = b.dataset.metric === key;
      b.setAttribute("aria-pressed", String(on));
      if (on) b.dataset.dir = state.dir > 0 ? "asc" : "desc"; // arrow; pressing it again flips the order
      else delete b.dataset.dir;
    });
    const withValue = shown.filter((f) => valueOf(f, key) != null);
    const values = withValue.map((f) => /** @type {number} */ (valueOf(f, key)));
    // Average fund size isn't shown (a few very large funds skew it); the table leaves it out too.
    const avg = key === "aum" ? null : average(peers().map((f) => /** @type {number|null} */ (valueOf(f, key))));
    const lo = Math.min(0, ...values, avg ?? 0);
    const hi = Math.max(0, ...values, avg ?? 0);
    const pos = (/** @type {number} */ v) => (((v - lo) / (hi - lo || 1)) * 100).toFixed(2);
    const zero = pos(0);
    const anyPicked = state.picked.length > 0;

    ui.chartKey.innerHTML =
      avg == null ? "" : `<span class="fr-chart__avgkey" aria-hidden="true"></span>${averageName()} <strong>${metricText(key, avg)}</strong>`;
    ui.rank.innerHTML = withValue
      .map((f) => {
        const v = /** @type {number} */ (valueOf(f, key));
        const picked = state.picked.includes(f.code);
        const color = picked ? colorOf(f.code) : anyPicked ? "frc-crest" : "frc-c1";
        const [from, to] = v < 0 ? [pos(v), zero] : [zero, pos(v)];
        return `<li class="fr-rank__row${picked ? " is-picked" : ""}">${pickBox(f, picked)}
<span class="fr-place">${place.get(f.code) ?? ""}</span>
<span class="fr-rank__fund">${fundLabel(f, false)}</span>
<span class="fr-rank__track" aria-hidden="true"><span class="fr-rank__zero" style="--x:${zero}%"></span><span class="fr-rank__bar ${color}${v < 0 ? " is-neg" : ""}" style="--x:${from}%;--w:${(Number(to) - Number(from)).toFixed(2)}%"></span>${avg == null ? "" : `<span class="fr-rank__avg" style="--x:${pos(avg)}%"></span>`}</span>
<span class="fr-rank__value">${metricText(key, v)}</span></li>`;
      })
      .join("");
    const missing = shown.length - withValue.length;
    const what = key === "ter" ? "expense ratio" : key === "aum" ? "fund size" : `${SORT_LABELS[Number(key.slice(1))]} return`;
    ui.chartNote.hidden = missing === 0;
    ui.chartNote.textContent =
      missing === 0 ? "" : `${missing} ${missing === 1 ? "fund has" : "funds have"} no ${what} yet (usually newer funds) and ${missing === 1 ? "isn't" : "aren't"} shown here. The table lists every fund.`;
  }

  /** Table view rows, the category average row and the sort marks on the headings. */
  function renderTable(/** @type {Fund[]} */ shown, /** @type {Map<string, number>} */ place) {
    ui.rows.innerHTML = shown
      .map((f) => {
        const picked = state.picked.includes(f.code);
        const cells = f.ret
          .map((v, i) => `<td class="fr-num${state.sort === `r${i}` ? " is-sorted" : ""}">${pct(v)}</td>`)
          .join("");
        return `<tr${picked ? ' class="is-picked"' : ""}>
<th scope="row" class="fr-col-fund"><div class="fr-fund">
${pickBox(f, picked)}
<span class="fr-place">${place.get(f.code) ?? ""}</span>
${fundLabel(f, picked)}</div></th>
<td class="fr-num">${navFormat.format(f.nav)}${f.date !== data.navDate ? `<span class="fr-fund__meta">${shortDate(f.date)}</span>` : ""}</td>${cells}
<td class="fr-num${state.sort === "ter" ? " is-sorted" : ""}">${f.ter == null ? NA : `${f.ter.toFixed(2)}%`}</td>
<td class="fr-num${state.sort === "aum" ? " is-sorted" : ""}">${f.aum == null ? NA : croreFormat.format(f.aum)}</td>
<td class="fr-risk">${f.risk ? esc(f.risk) : NA}</td></tr>`;
      })
      .join("");

    // Average of the whole category or sector, whatever the fund house and search filters.
    const all = peers();
    const avgTer = average(all.map((f) => f.ter));
    ui.avg.innerHTML = `<tr><th scope="row" class="fr-col-fund"><div class="fr-fund"><span class="fr-fund__name">${averageName()} <span class="fr-fund__count">(${all.length} fund${all.length === 1 ? "" : "s"})</span></span></div></th>
<td class="fr-num"></td>${PERIODS.map((_, i) => `<td class="fr-num">${pct(average(all.map((f) => f.ret[i])))}</td>`).join("")}
<td class="fr-num">${avgTer == null ? NA : `${avgTer.toFixed(2)}%`}</td><td class="fr-num"></td><td></td></tr>`;

    // Sort state on the column headings.
    ui.head.querySelectorAll("th[data-key]").forEach((th) => {
      const key = /** @type {HTMLElement} */ (th).dataset.key;
      if (key === state.sort) th.setAttribute("aria-sort", state.dir > 0 ? "ascending" : "descending");
      else th.removeAttribute("aria-sort");
    });
  }

  function togglePick(/** @type {string} */ code, /** @type {boolean} */ on) {
    state.picked = state.picked.filter((c) => c !== code);
    state.slots.delete(code);
    if (on && state.picked.length < MAX_PICK) {
      state.picked.push(code);
      // The lowest colour no other ticked fund is using.
      const used = new Set(state.slots.values());
      state.slots.set(code, [0, 1, 2, 3].find((s) => !used.has(s)) ?? 0);
    }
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
    // Open first: the chart is drawn at the dialog's real width, which is 0 while it is closed.
    if (typeof ui.dialog.showModal === "function") ui.dialog.showModal();
    else ui.dialog.setAttribute("open", "");
    renderCompare();
  }

  function renderCompare() {
    const funds = state.picked.map((code) => /** @type {Fund} */ (data.funds.find((f) => f.code === code))).filter(Boolean);
    // An average column when every fund is in the same category, or for sectoral and thematic
    // funds the same sector (an average of banks and pharma companies would compare nothing).
    const group = (/** @type {Fund} */ f) => `${f.cat}/${f.sector ?? ""}`;
    const sameCategory = funds.every((f) => group(f) === group(funds[0]));
    const bySector = funds[0].sector != null;
    const categoryFunds = byCategory[funds[0].cat].filter((f) => f.sector === funds[0].sector);
    const avgName = bySector ? "Sector average" : "Category average";
    const categoryText = (/** @type {Fund} */ f) =>
      `${esc(data.categories[f.cat].name)}${f.sector ? `<span class="fr-fund__meta">${esc(sectorName(f.sector))}</span>` : ""}`;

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

    const avgReturns = PERIODS.map((_, i) => average(categoryFunds.map((f) => f.ret[i])));
    const returnRows = PERIODS.map((label, i) => {
      const values = funds.map((f) => f.ret[i]);
      const top = best(values, 1);
      return row(label, values.map((v) => mark(pct(v), v != null && v === top, "Highest")), pct(avgReturns[i]));
    }).join("");
    const ters = funds.map((f) => f.ter);
    const cheapest = best(ters, -1);
    const avgTer = average(categoryFunds.map((f) => f.ter));

    // Chart series: the funds in the order of the table's columns, then the category average
    // (only when every fund is in the same category, as for the table's average column).
    const series = funds.map((f) => ({ name: f.name, color: colorOf(f.code), values: f.ret }));
    if (sameCategory) series.push({ name: avgName, color: "frc-cavg", values: avgReturns });
    const legend = series
      .map((s) => `<li><i class="frc-key ${s.color}" aria-hidden="true"></i>${esc(s.name)}</li>`)
      .join("");

    ui.compare.innerHTML = `<section class="frc" aria-labelledby="frc-title">
<h3 class="frc__title" id="frc-title">Returns by period</h3>
<p class="frc__sub">1M and 6M: absolute returns. 1Y, 3Y and 5Y: per year (CAGR). Point at a period to see its figures; the table below lists them all.</p>
<ul class="frc-legend">${legend}</ul>
<div class="frc-chart" data-frc-chart></div>
</section>
<div class="fr-compare-wrap">
<table class="fr-compare">
<caption class="sr-only">The ticked funds side by side</caption>
<thead><tr><th scope="col"><span class="sr-only">Detail</span></th>${funds
      .map(
        (f) => `<th scope="col"><span class="fr-compare__name"><i class="fr-swatch ${colorOf(f.code)}" aria-hidden="true"></i>${esc(f.name)}</span>
<button class="fr-compare__remove" type="button" data-unpick="${f.code}">Remove<span class="sr-only"> ${esc(f.name)}</span></button></th>`,
      )
      .join("")}${sameCategory ? `<th scope="col" class="fr-compare__avg">${avgName}</th>` : ""}</tr></thead>
<tbody>
${row("Fund house", funds.map((f) => esc(data.amcs[f.amc])))}
${row("Category", funds.map(categoryText), categoryText(funds[0]))}
${row("NAV (₹)", funds.map((f) => `${navFormat.format(f.nav)} <span class="fr-fund__meta">${shortDate(f.date)}</span>`))}
${returnRows}
${row("Expense ratio", ters.map((v) => mark(v == null ? NA : `${v.toFixed(2)}%`, v != null && v === cheapest, "Lowest")), avgTer == null ? NA : `${avgTer.toFixed(2)}%`)}
${row("Fund size (₹ cr)", funds.map((f) => (f.aum == null ? NA : croreFormat.format(f.aum))))}
${row("Risk level", funds.map((f) => (f.risk ? esc(f.risk) : NA)))}
${row("Benchmark", funds.map((f) => (f.benchmark ? esc(f.benchmark) : NA)))}
</tbody></table>
</div>`;

    renderReturnsChart(/** @type {HTMLElement} */ (ui.compare.querySelector("[data-frc-chart]")), {
      labels: SHORT_PERIODS,
      longLabels: LONG_PERIODS,
      series,
    });
  }
}
