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
    outputs: (r, v) => {
      const rules = /** @type {any} */ (v).rules;
      const caps = rules.caps;
      const senior = (v.age ?? 0) >= 1;
      const minus = (/** @type {number} */ x) => (x > 0 ? `− ${formatINR(x)}` : formatINR(0));
      const roundUp = (/** @type {number} */ x) => formatINR(Math.ceil(x / 100) * 100); // break-even, to the next ₹100

      // Headline: which regime costs less, and by how much.
      const bothNil = r.new.total === 0 && r.old.total === 0;
      const verdict = bothNil
        ? "You pay no tax under either regime"
        : r.better === "new" ? "The new regime saves you"
        : r.better === "old" ? "The old regime saves you"
        : "Both regimes cost the same";
      const saving = r.better === "same" ? (bothNil ? formatINR(0) : `${formatINR(r.new.total)} a year`) : `${formatINR(r.saving)} a year`;
      const savingMonthly = r.better === "same" ? "" : `That's ${formatINR(r.saving / 12)} more in hand each month.`;

      // When the old regime catches up, measured in old-regime deductions (the standard deduction aside).
      const yours = formatINR(r.old.deductions);
      const breakEvenText = bothNil
        ? ""
        : r.better === "new"
          ? `The old regime would cost less only if your deductions reached ${roundUp(r.breakEven)}. Yours come to ${yours}.`
          : r.better === "old"
            ? `The old regime stays cheaper while your deductions are above ${roundUp(r.breakEven)}. Yours come to ${yours}.`
            : `With deductions of ${yours}, both regimes come out the same.`;

      const regime = (/** @type {any} */ x) => ({
        gross: formatINR(x.gross),
        std: minus(x.standardDeduction),
        ded: minus(x.deductions),
        taxable: formatINR(x.taxable),
        slabTax: formatINR(x.slabTax),
        rebate: minus(x.rebate),
        surchargeCess: formatINR(x.surcharge + x.cess),
        surcharge: formatINR(x.surcharge),
        cessOnly: formatINR(x.cess),
        total: formatINR(x.total),
        meta: `${formatINR(Math.max(0, x.gross - x.total) / 12)} a month after tax, ${x.gross > 0 ? ((x.total / x.gross) * 100).toFixed(1) : "0"}% of income`,
      });
      const n = regime(r.new);
      const o = regime(r.old);

      // Each deduction row: its limit (or that only part of it counts) and the tax it saves.
      const item = (/** @type {string} */ key) => r.old.items[key];
      const claimed = (/** @type {string} */ key) => Math.max(0, Number(v[key]) || 0);
      const saves = (/** @type {string} */ key) => (claimed(key) > 0 ? `Saves ${formatINR(r.saves[key])}` : "");
      const cap = (/** @type {string} */ key, /** @type {number} */ limit, /** @type {string} */ upTo = `Up to ${formatINR(limit)}`) =>
        claimed(key) > limit ? `Only ${formatINR(limit)} counts` : upTo;

      const basic = Math.min(claimed("basic"), claimed("salary"));
      const empNew = basic * rules.employerNps.new;
      const empOld = basic * (v.govtEmployer ? rules.employerNps.oldGovt : rules.employerNps.old);
      const empCap = v.govtEmployer || empNew === empOld
        ? `Up to ${formatINR(empNew)} (14% of basic + DA)`
        : `Up to ${formatINR(empNew)}, or ${formatINR(empOld)} in the old regime`;
      const selfCap = senior ? caps.d80SelfSenior : caps.d80Self;
      const parentsCap = v.parentsSenior ? caps.d80ParentsSenior : caps.d80Parents;
      const interestCap = senior ? caps.savingsInterestSenior : caps.savingsInterest;

      return {
        verdict, saving, savingMonthly, breakEvenText,
        newGross: n.gross, oldGross: o.gross,
        newStd: n.std, oldStd: o.std,
        newDed: n.ded, oldDed: o.ded,
        newTaxable: n.taxable, oldTaxable: o.taxable,
        newSlabTax: n.slabTax, oldSlabTax: o.slabTax,
        newRebate: n.rebate, oldRebate: o.rebate,
        newSurchargeCess: n.surchargeCess, oldSurchargeCess: o.surchargeCess,
        newSurcharge: n.surcharge, oldSurcharge: o.surcharge,
        newCessOnly: n.cessOnly, oldCessOnly: o.cessOnly,
        newTotal: n.total, oldTotal: o.total,
        newMeta: n.meta, oldMeta: o.meta,
        dedSave: formatINR(r.deductionsSave),

        employerNpsCap: claimed("employerNps") > empNew ? `Only ${formatINR(empNew)} counts (14% of basic + DA)` : empCap,
        employerNpsSave: claimed("employerNps") > 0
          ? `Saves ${formatINR(r.newEmployerNpsSaves)} new, ${formatINR(r.saves.employerNps)} old`
          : "",
        c80Cap: cap("c80", caps.c80), c80Save: saves("c80"),
        npsOwnCap: cap("npsOwn", caps.npsOwn, `Up to ${formatINR(caps.npsOwn)}, over and above 80C`), npsOwnSave: saves("npsOwn"),
        d80SelfCap: cap("d80Self", selfCap, `Up to ${formatINR(selfCap)}${senior ? " at 60 or older" : ""}`), d80SelfSave: saves("d80Self"),
        d80ParentsCap: cap("d80Parents", parentsCap, `Up to ${formatINR(parentsCap)}${v.parentsSenior ? " for parents 60 or older" : ""}`),
        d80ParentsSave: saves("d80Parents"),
        hraExempt: formatINR(item("hra")),
        hraSave: item("hra") > 0 ? `Saves ${formatINR(r.saves.hra)}` : "",
        homeLoanCap: cap("homeLoan", caps.homeLoan, `Up to ${formatINR(caps.homeLoan)}, for the home you live in`), homeLoanSave: saves("homeLoan"),
        eduLoanCap: "No limit, for up to 8 years", eduLoanSave: saves("eduLoan"),
        savingsInterestLaw: senior ? "80TTB, section 153." : "80TTA, section 153.",
        savingsInterestCap: claimed("savingsInterest") > claimed("otherIncome") && claimed("otherIncome") < interestCap
          ? "Add this interest to other income above"
          : cap("savingsInterest", interestCap, senior ? `Any deposits, up to ${formatINR(interestCap)}` : `Savings accounts, up to ${formatINR(interestCap)}`),
        savingsInterestSave: saves("savingsInterest"),
        otherDeductionsSave: saves("otherDeductions"),
      };
    },
    // Regime tiles: bar length by total tax; the cheaper regime is tagged and tinted.
    // Slab-wise panel: one row per slab for each regime; slabs your income doesn't reach are muted.
    dom: (r, form) => {
      for (const key of ["new", "old"]) {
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
      for (const key of ["new", "old"]) {
        form.querySelectorAll(`[data-regime="${key}"]`).forEach((node) => {
          const el = /** @type {HTMLElement} */ (node);
          el.style.setProperty("--bar", String(r[key].total / max));
          el.classList.toggle("is-better", r.better === key);
        });
      }
      form.querySelectorAll("[data-better]").forEach((el) => {
        /** @type {HTMLElement} */ (el).dataset.better = r.better;
      });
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
