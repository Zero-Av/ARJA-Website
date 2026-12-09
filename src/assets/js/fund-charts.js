// @ts-check
// Compare window chart on the Fund Returns page: one group of columns per period (1M to 5Y), one
// column per ticked fund in its own colour, and a grey column for the category average.
// The compare table under the chart lists every value, so the tooltip only adds convenience.

const SVG = "http://www.w3.org/2000/svg";

/**
 * @typedef {{ name: string, color: string, values: (number|null)[] }} Series
 *   color: a class that sets --c (frc-c1..frc-c4 for funds, frc-cavg for the category average)
 * @typedef {{ labels: string[], longLabels: string[], series: Series[] }} ChartData
 */

/** @param {string} tag @param {Record<string, string | number>} attrs */
function el(tag, attrs = {}) {
  const node = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  return node;
}

/** "−2.5%", "0%", "12%": tick labels, one decimal only where the step needs it. */
function tickLabel(/** @type {number} */ v, /** @type {number} */ step) {
  const digits = Number.isInteger(step) ? 0 : 1;
  const text = `${Math.abs(v).toFixed(digits)}%`;
  return v < 0 ? `−${text}` : text;
}

/** "−0.62%", "16.30%": values in the tooltip. */
const valueLabel = (/** @type {number} */ v) => (v < 0 ? `−${Math.abs(v).toFixed(2)}%` : `${v.toFixed(2)}%`);

/** Tidy evenly spaced ticks covering min..max (both of which include 0). */
function niceTicks(/** @type {number} */ min, /** @type {number} */ max) {
  const span = max - min || 1;
  const rough = span / 4;
  const pow = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * pow).find((s) => s >= rough) ?? 10 * pow;
  const lo = Math.floor(min / step + 1e-9) * step; // the nudge only absorbs float error (0 stays 0)
  const hi = Math.ceil(max / step - 1e-9) * step || step;
  const ticks = [];
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(Math.round(v * 1e6) / 1e6);
  return { lo, hi, ticks, step };
}

/** A column from the baseline y0 to the value at y1: rounded at the data end, square at the baseline. */
function columnPath(/** @type {number} */ x, /** @type {number} */ w, /** @type {number} */ y0, /** @type {number} */ y1) {
  const h = Math.abs(y1 - y0);
  if (h < 0.5) return "";
  const r = Math.min(4, w / 2, h);
  const s = y1 < y0 ? 1 : -1; // 1: grows up from the baseline, -1: grows down (a negative return)
  return `M${x},${y0}V${y1 + s * r}Q${x},${y1} ${x + r},${y1}H${x + w - r}Q${x + w},${y1} ${x + w},${y1 + s * r}V${y0}Z`;
}

/**
 * Draws the chart into the container at its real pixel width and redraws it when the width changes.
 * @param {HTMLElement} container
 * @param {ChartData} data
 */
export function renderReturnsChart(container, data) {
  const state = /** @type {any} */ (container);
  state.__frc = data;
  draw(container, data, true);
  if (!state.__frcObserved && "ResizeObserver" in window) {
    state.__frcObserved = true;
    let lastWidth = container.clientWidth;
    let raf = 0;
    new ResizeObserver(() => {
      if (!container.clientWidth || container.clientWidth === lastWidth) return;
      lastWidth = container.clientWidth;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => draw(container, state.__frc, false));
    }).observe(container);
  }
}

/** @param {HTMLElement} container @param {ChartData} data @param {boolean} animate */
function draw(container, { labels, longLabels, series }, animate) {
  const width = Math.max(260, container.clientWidth);
  const height = width < 560 ? 210 : 240;
  const m = { top: 12, right: 4, bottom: 28, left: 46 };
  const plotW = width - m.left - m.right;
  const plotH = height - m.top - m.bottom;

  const values = /** @type {number[]} */ (series.flatMap((s) => s.values).filter((v) => v != null));
  const { lo, hi, ticks, step } = niceTicks(Math.min(0, ...values), Math.max(0, ...values));
  const y = (/** @type {number} */ v) => m.top + plotH - ((v - lo) / (hi - lo)) * plotH;
  const y0 = Math.round(y(0));

  const svg = el("svg", { width, height, viewBox: `0 0 ${width} ${height}`, class: "frc-svg", "aria-hidden": "true" });
  if (animate && !matchMedia("(prefers-reduced-motion: reduce)").matches) svg.classList.add("frc-svg--grow");

  // Gridlines and y-axis labels (hairlines; the zero line a step darker).
  const grid = el("g", { class: "frc-grid" });
  for (const t of ticks) {
    const ty = Math.round(y(t)) + 0.5;
    grid.append(el("line", { x1: m.left, x2: width - m.right, y1: ty, y2: ty, class: t === 0 ? "frc-zero" : "" }));
    const label = el("text", { x: m.left - 8, y: ty, "text-anchor": "end", "dominant-baseline": "middle" });
    label.textContent = tickLabel(t, step);
    grid.append(label);
  }
  svg.append(grid);

  // Columns: groups of up to 5 (4 funds and the average), 2 px apart, at most 24 px wide.
  const k = series.length;
  const band = plotW / labels.length;
  const gap = 2;
  const barW = Math.max(4, Math.min(24, Math.floor((band * 0.78 - gap * (k - 1)) / k)));
  const groupW = barW * k + gap * (k - 1);
  const groups = el("g", { class: "frc-groups" });
  labels.forEach((_, i) => {
    const g = el("g", { class: "frc-group" });
    g.setAttribute("style", `--d:${i * 70}ms`);
    const x0 = m.left + band * i + (band - groupW) / 2;
    series.forEach((s, j) => {
      const v = s.values[i];
      const x = Math.round(x0 + j * (barW + gap));
      if (v == null) {
        // No figure yet (a fund younger than the period): a dash where its column would be.
        const dash = el("text", { x: x + barW / 2, y: y0 - 5, "text-anchor": "middle", class: "frc-none" });
        dash.textContent = "–";
        g.append(dash);
        return;
      }
      const d = columnPath(x, barW, y0, y(v));
      if (d) g.append(el("path", { d, class: `frc-col ${s.color}${v < 0 ? " is-neg" : ""}` }));
    });
    groups.append(g);
  });
  svg.append(groups);

  // Period labels under each group.
  const xAxis = el("g", { class: "frc-x" });
  labels.forEach((label, i) => {
    const t = el("text", { x: m.left + band * i + band / 2, y: height - 8, "text-anchor": "middle" });
    t.textContent = label;
    xAxis.append(t);
  });
  svg.append(xAxis);

  // Hover and tap targets: each whole group, full height, so the pointer never has to land on a column.
  const hits = el("g", { class: "frc-hits" });
  labels.forEach((_, i) => {
    const hit = el("rect", { x: m.left + band * i, y: m.top, width: band, height: plotH, fill: "transparent" });
    hit.dataset.index = String(i);
    hits.append(hit);
  });
  svg.append(hits);

  const tip = document.createElement("div");
  tip.className = "frc-tip";
  tip.hidden = true;

  /** One tooltip per period listing every fund: value first, name after. Text set with textContent. */
  const show = (/** @type {number} */ i) => {
    [...groups.children].forEach((g, n) => g.classList.toggle("is-dim", n !== i));
    const title = document.createElement("strong");
    title.className = "frc-tip__title";
    title.textContent = longLabels[i];
    const rows = series.map((s) => {
      const row = document.createElement("span");
      row.className = "frc-tip__row";
      const key = document.createElement("i");
      key.className = `frc-tip__key ${s.color}`;
      const value = document.createElement("b");
      const v = s.values[i];
      value.textContent = v == null ? "–" : valueLabel(v);
      const name = document.createElement("span");
      name.textContent = s.name;
      row.append(key, value, name);
      return row;
    });
    tip.replaceChildren(title, ...rows);
    tip.classList.remove("frc-tip--below"); // measure it at its floating width first
    tip.hidden = false;
    // Beside the group (right of it, or left where there's no room) so it never covers the columns
    // being read. Where neither side has room (phones), it becomes a panel under the chart.
    const gapX = 10;
    const right = m.left + band * i + (band + groupW) / 2 + gapX;
    const leftSide = m.left + band * i + (band - groupW) / 2 - gapX - tip.offsetWidth;
    const fitsBeside = right + tip.offsetWidth <= width || leftSide >= 0;
    tip.classList.toggle("frc-tip--below", !fitsBeside);
    tip.style.transform = fitsBeside
      ? `translate(${Math.round(right + tip.offsetWidth <= width ? right : leftSide)}px, ${m.top}px)`
      : "";
  };
  const hide = () => {
    tip.hidden = true;
    for (const g of groups.children) g.classList.remove("is-dim");
  };
  const onPointer = (/** @type {PointerEvent} */ e) => {
    const index = /** @type {SVGElement} */ (e.target).dataset?.index;
    if (index != null) show(Number(index));
  };
  hits.addEventListener("pointermove", onPointer);
  hits.addEventListener("pointerdown", onPointer);
  // Mouse: hide on leaving. Touch: the tooltip stays until the next tap elsewhere.
  hits.addEventListener("pointerleave", (e) => {
    if (e.pointerType === "mouse") hide();
  });
  container.onpointerdown = (e) => {
    if (!(/** @type {Element} */ (e.target).closest(".frc-hits"))) hide();
  };

  container.replaceChildren(svg, tip);
}
