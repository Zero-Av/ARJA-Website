// @ts-check
// The seven calculators: what each computes, what it prints, and what it charts.
import { sipPlan, lumpsumPlan, goalPlan, retirementPlan, taxSaving, incomeTax, formatINR, formatWords } from "./finance.js";

/** "₹37,77,255" plus "37.8 lakh" read-along, when big enough. */
const withWords = (/** @type {number} */ n) => {
  const w = formatWords(n);
  return w ? `about ${w}` : "";
};

/** @type {Record<string, import("./ui.js").CalcDef>} */
export const calculators = {
  sip: growthCalculator((v) => sipPlan({ amount: v.amount, rate: v.rate, years: v.years, inflation: v.inflation ?? 0 })),
  lumpsum: growthCalculator((v) => lumpsumPlan({ amount: v.amount, rate: v.rate, years: v.years, inflation: v.inflation ?? 0 })),

  education: goalCalculator(),
  marriage: goalCalculator(),

  retirement: {
    check: (v) => {
      if (v.retireAge <= v.age) return "Your retirement age needs to be more than your current age.";
      if (v.lifeExpectancy <= v.retireAge) return "Life expectancy needs to be more than your retirement age.";
      return "";
    },
    compute: (v) => retirementPlan({
      age: v.age, retireAge: v.retireAge, lifeExpectancy: v.lifeExpectancy,
      expense: v.expense, inflation: v.inflation, rate: v.rate, postRate: v.postRate,
    }),
    outputs: (r) => ({
      sip: formatINR(r.sip),
      corpus: formatINR(r.corpus),
      corpusWords: withWords(r.corpus),
      expenseAtRetirement: formatINR(r.monthlyExpenseAtRetirement),
      yearsToRetire: `${r.yearsToRetire} years`,
      yearsInRetirement: `${r.yearsInRetirement} years`,
      retireSummary: `Invest for ${r.yearsToRetire} years, then it lasts ${r.yearsInRetirement} years of retirement`,
      lumpsum: formatINR(r.lumpsum),
    }),
    chart: (r) => ({ rows: r.schedule, target: r.corpus, targetLabel: "Corpus", investedLabel: "Invested", gainsLabel: "Gains" }),
  },

  tax: {
    compute: (v) => taxSaving({ amount: v.amount, slab: v.slab, limit: v.limit, cess: v.cess, regime: v.regime ?? 0 }),
    outputs: (r, v) => ({
      taxSaved: formatINR(r.taxSaved),
      eligible: formatINR(r.eligible),
      overLimit: r.overLimit > 0 ? `${formatINR(r.overLimit)} of your investment is above the limit and won't reduce your tax.` : "",
      regimeNote: r.isNew
        ? "The new tax regime doesn't allow a deduction for ELSS or other 80C investments, so they don't reduce your tax. ELSS can still suit you as a long-term equity investment."
        : "",
      slab: r.isNew ? "Not used" : `${v.slab}%`,
    }),
    // The slab choice only matters under the old regime.
    dom: (r, form) => {
      form.querySelectorAll("[data-old-only]").forEach((el) => el.classList.toggle("is-muted", r.isNew));
    },
  },

  incomeTax: {
    compute: (v) => incomeTax(/** @type {any} */ (v)),
    outputs: (r) => {
      const verdict =
        r.better === "same" ? "Both regimes cost the same" : r.better === "new" ? "The new regime saves you" : "The old regime saves you";
      const row = (/** @type {any} */ x) => ({
        deductions: formatINR(x.standardDeduction + x.deductions),
        taxable: formatINR(x.taxable),
        tax: formatINR(x.tax),
        cess: formatINR(x.surcharge + x.cess),
        total: formatINR(x.total),
        monthly: formatINR(Math.max(0, x.gross - x.total) / 12),
        rate: x.gross > 0 ? `${((x.total / x.gross) * 100).toFixed(1)}%` : "0%",
      });
      const o = row(r.old);
      const n = row(r.new);
      // The slab-wise panel's summary lines, after the slab rows.
      const minus = (/** @type {number} */ x) => (x > 0 ? `− ${formatINR(x)}` : formatINR(0));
      const steps = (/** @type {any} */ x) => ({
        slabTax: formatINR(x.slabTax),
        rebate: minus(x.rebate),
        surcharge: formatINR(x.surcharge),
        cessOnly: formatINR(x.cess),
      });
      const os = steps(r.old);
      const ns = steps(r.new);
      return {
        verdict,
        saving: r.better === "same" ? formatINR(0) : `${formatINR(r.saving)} a year`,
        oldTotal: o.total, newTotal: n.total,
        oldDeductions: o.deductions, newDeductions: n.deductions,
        oldTaxable: o.taxable, newTaxable: n.taxable,
        oldTax: o.tax, newTax: n.tax,
        oldCess: o.cess, newCess: n.cess,
        oldMonthly: o.monthly, newMonthly: n.monthly,
        oldRate: o.rate, newRate: n.rate,
        oldSlabTax: os.slabTax, newSlabTax: ns.slabTax,
        oldRebate: os.rebate, newRebate: ns.rebate,
        oldSurcharge: os.surcharge, newSurcharge: ns.surcharge,
        oldCessOnly: os.cessOnly, newCessOnly: ns.cessOnly,
      };
    },
    // Comparison bars: length by total tax; the cheaper regime is marked.
    // Slab-wise panel: one row per slab for each regime; slabs your income doesn't reach are muted.
    dom: (r, form) => {
      for (const key of ["old", "new"]) {
        const body = form.querySelector(`[data-slab-rows="${key}"]`);
        if (!body) continue;
        body.innerHTML = r[key].slabs
          .map((/** @type {any} */ s) => {
            // Slab edges in lakh ("₹2.5 lakh"), the way slabs are usually written; short enough for phones.
            const lakh = (/** @type {number} */ x) => `₹${Number((x / 100000).toFixed(2))} lakh`;
            const range = s.to == null ? `Above ${lakh(s.from)}` : s.from === 0 ? `Up to ${lakh(s.to)}` : `${lakh(s.from)} – ${lakh(s.to)}`;
            const rate = s.rate === 0 ? "Nil" : `${Math.round(s.rate * 1000) / 10}%`;
            return `<tr${s.amount > 0 ? "" : ' class="is-empty"'}><th scope="row">${range}</th><td>${rate}</td><td>${formatINR(s.amount)}</td><td>${formatINR(s.tax)}</td></tr>`;
          })
          .join("");
      }
      const max = Math.max(r.old.total, r.new.total, 1);
      for (const key of ["old", "new"]) {
        const bar = /** @type {HTMLElement | null} */ (form.querySelector(`[data-bar="${key}"]`));
        if (!bar) continue;
        bar.style.setProperty("--bar", String(r[key].total / max));
        bar.classList.toggle("is-better", r.better === key);
      }
      const table = /** @type {HTMLElement | null} */ (form.querySelector(".regime-table"));
      if (table) table.dataset.better = r.better;
    },
  },
};

/**
 * SIP and lump sum share one shape: future value, plus its worth in today's money
 * (inflation-adjusted), drawn as a line over the bars.
 * @param {(v: Record<string, number>) => any} compute
 */
function growthCalculator(compute) {
  return {
    compute,
    outputs: (/** @type {any} */ r, /** @type {Record<string, number>} */ v) => ({
      value: formatINR(r.value),
      valueWords: withWords(r.value),
      invested: formatINR(r.invested),
      gains: formatINR(r.gains),
      real: formatINR(r.real),
      inflationNote: `at ${Math.round((v.inflation ?? 0) * 10) / 10}% inflation a year`,
    }),
    chart: (/** @type {any} */ r, /** @type {Record<string, number>} */ v) => ({
      rows: r.schedule,
      showReal: (v.inflation ?? 0) > 0,
      investedLabel: "Invested",
      gainsLabel: "Gains",
    }),
  };
}

/** Kids education and kids marriage share one shape. */
function goalCalculator() {
  return {
    compute: (/** @type {Record<string, number>} */ v) => goalPlan({ cost: v.cost, years: v.years, inflation: v.inflation, rate: v.rate }),
    outputs: (/** @type {any} */ r) => ({
      sip: formatINR(r.sip),
      futureCost: formatINR(r.futureCost),
      futureCostWords: withWords(r.futureCost),
      lumpsum: formatINR(r.lumpsum),
      invested: formatINR(r.invested),
    }),
    chart: (/** @type {any} */ r) => ({ rows: r.schedule, target: r.futureCost, targetLabel: "Goal", investedLabel: "Invested", gainsLabel: "Gains" }),
  };
}
