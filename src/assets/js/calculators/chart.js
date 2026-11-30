// @ts-check
import { formatCompact, formatINR } from "./finance.js";
import { prefersReducedMotion } from "../modules/motion.js";

const SVG = "http://www.w3.org/2000/svg";

/**
 * @typedef {{ year: number, invested: number, value: number, real?: number }} Row
 * @typedef {{ target?: number, targetLabel?: string, investedLabel?: string, gainsLabel?: string, animate?: boolean, showReal?: boolean }} ChartOptions
 */

/** Round a maximum up to a tidy axis value and return 4 evenly spaced ticks. */
function niceScale(/** @type {number} */ max) {
  if (max <= 0) return { top: 1, ticks: [0, 1] };
  const rough = max / 4;
  const pow = Math.pow(10, Math.floor(Math.log10(rough)));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * pow).find((s) => s >= rough) ?? 10 * pow;
  const top = Math.ceil(max / step) * step;
  const ticks = [];
  for (let v = 0; v <= top + step / 2; v += step) ticks.push(v);
  return { top, ticks };
}

/** Path for a bar segment, optionally with rounded top corners (data end), flat at the baseline. */
function barPath(/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ w, /** @type {number} */ h, /** @type {number} */ r) {
  if (h <= 0) return "";
  r = Math.min(r, w / 2, h);
  if (r <= 0) return `M${x},${y}h${w}v${h}h${-w}z`;
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}

/** @param {string} tag @param {Record<string, string | number>} attrs */
function el(tag, attrs = {}) {
  const node = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  return node;
}

/**
 * Stacked bar chart of amount invested (bottom) and estimated gains (top), one bar per year.
 * Renders at the container's real pixel width so text stays crisp, and re-renders on resize.
 * @param {HTMLElement} container
 * @param {Row[]} rows
 * @param {ChartOptions} [options]
 */
export function renderGrowthChart(container, rows, options = {}) {
  const state = /** @type {any} */ (container);
  state.__chart = { rows, options: { ...options, animate: false } };
  draw(container, rows, options);

  if (!state.__observed && "ResizeObserver" in window) {
    state.__observed = true;
    let lastWidth = container.clientWidth;
    let raf = 0;
    new ResizeObserver(() => {
      if (container.clientWidth === lastWidth) return;
      lastWidth = container.clientWidth;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => draw(container, state.__chart.rows, state.__chart.options));
    }).observe(container);
  }
}

/** @param {HTMLElement} container @param {Row[]} rows @param {ChartOptions} options */
function draw(container, rows, options) {
  const width = Math.max(260, container.clientWidth);
  // A fixed height can be set per chart with data-chart-height (the compact home calculator uses 160).
  const fixedHeight = Number(container.dataset.chartHeight);
  const height = fixedHeight > 0 ? fixedHeight : Math.round(Math.min(300, Math.max(210, width * 0.48)));
  const m = { top: 16, right: 8, bottom: 30, left: 52 };
  const plotW = width - m.left - m.right;
  const plotH = height - m.top - m.bottom;

  const data = rows.map((r) => ({ ...r, gains: Math.max(0, r.value - r.invested) }));
  const maxTotal = Math.max(...data.map((d) => d.invested + d.gains), options.target ?? 0, 1);
  const { top, ticks } = niceScale(maxTotal);
  const y = (/** @type {number} */ v) => m.top + plotH - (v / top) * plotH;

  const svg = el("svg", { width, height, viewBox: `0 0 ${width} ${height}`, class: "chart__svg", "aria-hidden": "true" });

  // Grid and y-axis labels (recessive).
  const grid = el("g", { class: "chart__grid" });
  for (const t of ticks) {
    const ty = Math.round(y(t)) + 0.5;
    grid.append(el("line", { x1: m.left, x2: width - m.right, y1: ty, y2: ty, class: t === 0 ? "chart__baseline" : "" }));
    const label = el("text", { x: m.left - 8, y: ty, "text-anchor": "end", "dominant-baseline": "middle" });
    label.textContent = t === 0 ? "0" : formatCompact(t);
    grid.append(label);
  }
  svg.append(grid);

  // Bars.
  const n = data.length || 1;
  const band = plotW / n;
  const barW = Math.max(3, Math.min(28, band * 0.62));
  const radius = Math.min(4, barW / 2);
  const bars = el("g", { class: "chart__bars" });
  const animate = options.animate && !prefersReducedMotion();
  if (animate) svg.classList.add("chart__svg--grow");

  data.forEach((d, i) => {
    const x = m.left + band * i + (band - barW) / 2;
    const g = el("g", { class: "chart__bar" });
    if (animate) g.setAttribute("style", `animation-delay:${Math.round((i / n) * 360)}ms`);
    const investedTop = y(d.invested);
    const investedH = y(0) - investedTop;
    const gainsH = (d.gains / top) * plotH;
    const showGains = gainsH > 2.5;
    // A 2 px surface gap separates the two segments; the top of the stack gets the rounded data end.
    g.append(el("path", { d: barPath(x, investedTop, barW, investedH, showGains ? 0 : radius), class: "chart__invested" }));
    if (showGains) {
      const gTop = investedTop - gainsH;
      g.append(el("path", { d: barPath(x, gTop, barW, gainsH - 2, radius), class: "chart__gains" }));
    }
    bars.append(g);
  });
  svg.append(bars);

  // Value in today's money (inflation-adjusted): a line over the bars, with a surface-coloured
  // underlay so it reads on both the light and the dark green segments.
  const hasReal = options.showReal && data.length > 0 && data.every((d) => typeof d.real === "number");
  if (hasReal) {
    const pts = data.map((d, i) => [m.left + band * i + band / 2, y(/** @type {number} */ (d.real))]);
    const dPath = pts.map(([px, py], i) => `${i ? "L" : "M"}${px.toFixed(1)},${py.toFixed(1)}`).join("");
    const real = el("g", { class: "chart__real" });
    real.append(el("path", { d: dPath, class: "chart__real-halo" }), el("path", { d: dPath, class: "chart__real-line" }));
    if (n <= 15) for (const [px, py] of pts) real.append(el("circle", { cx: px, cy: py, r: 3.5, class: "chart__real-dot" }));
    svg.append(real);
  }

  // Goal line.
  if (options.target) {
    const ty = Math.round(y(options.target)) + 0.5;
    svg.append(el("line", { x1: m.left, x2: width - m.right, y1: ty, y2: ty, class: "chart__target" }));
    const label = el("text", { x: width - m.right, y: ty - 7, "text-anchor": "end", class: "chart__target-label" });
    label.textContent = `${options.targetLabel ?? "Goal"} ${formatCompact(options.target)}`;
    svg.append(label);
  }

  // X-axis labels: clean multiples (5y, 10y...), at most ~8, always the last year.
  const maxLabels = Math.max(2, Math.floor(plotW / 56));
  const every = [1, 2, 5, 10].find((s) => Math.ceil(n / s) <= maxLabels) ?? 10;
  const xAxis = el("g", { class: "chart__x" });
  data.forEach((d, i) => {
    const isLast = i === n - 1;
    if (!isLast && d.year % every !== 0) return;
    if (!isLast && n - d.year < every * 0.6 && every > 1) return; // too close to the last label
    const t = el("text", { x: m.left + band * i + band / 2, y: height - 8, "text-anchor": "middle" });
    t.textContent = `${d.year}y`;
    xAxis.append(t);
  });
  svg.append(xAxis);

  // Hover layer: hit areas the full height of each column, wider than the bar.
  const hits = el("g", { class: "chart__hits" });
  data.forEach((d, i) => {
    const hit = el("rect", { x: m.left + band * i, y: m.top, width: band, height: plotH, fill: "transparent" });
    hit.dataset.index = String(i);
    hits.append(hit);
  });
  svg.append(hits);

  // Tooltip (HTML so it can wrap and use the page font).
  let tip = /** @type {HTMLElement | null} */ (container.querySelector(".chart__tip"));
  if (!tip) {
    tip = document.createElement("div");
    tip.className = "chart__tip";
    tip.hidden = true;
  }
  const show = (/** @type {number} */ i) => {
    const d = data[i];
    const barEls = bars.children;
    for (let k = 0; k < barEls.length; k++) barEls[k].classList.toggle("is-dim", k !== i);
    tip.innerHTML =
      `<strong>Year ${d.year}</strong>` +
      `<span><i class="chart__key chart__key--invested"></i>${options.investedLabel ?? "Invested"} ${formatINR(d.invested)}</span>` +
      `<span><i class="chart__key chart__key--gains"></i>${options.gainsLabel ?? "Gains"} ${formatINR(d.gains)}</span>` +
      `<span class="chart__tip-total">Total ${formatINR(d.invested + d.gains)}</span>` +
      (hasReal ? `<span class="chart__tip-real"><i class="chart__key chart__key--real"></i>In today's money ${formatINR(/** @type {number} */ (d.real))}</span>` : "");
    tip.hidden = false;
    const barX = m.left + band * i + band / 2;
    const tipW = tip.offsetWidth;
    const left = Math.min(Math.max(0, barX - tipW / 2), width - tipW);
    const topPx = Math.max(0, y(d.invested + d.gains) - tip.offsetHeight - 10);
    tip.style.transform = `translate(${Math.round(left)}px, ${Math.round(topPx)}px)`;
  };
  const hide = () => {
    tip.hidden = true;
    for (const b of bars.children) b.classList.remove("is-dim");
  };
  hits.addEventListener("pointermove", (e) => {
    const target = /** @type {SVGElement} */ (e.target);
    if (target.dataset.index) show(Number(target.dataset.index));
  });
  hits.addEventListener("pointerleave", hide);

  container.replaceChildren(svg, tip);
}
