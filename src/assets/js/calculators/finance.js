// @ts-check
/**
 * Shared calculator maths. Pure functions, no DOM, so every calculator uses the
 * same tested formulas (see tests/finance.test.js).
 *
 * Conventions
 * - Rates are annual percentages (12 means 12% a year).
 * - SIPs are paid at the start of each month; monthly rate i = r / 12.
 *   FV = P × [((1 + i)^n − 1) / i] × (1 + i)
 * - Lump sums compound once a year.
 */

/** @param {number} pct */
const monthlyRate = (pct) => pct / 12 / 100;

/** Future value of a monthly SIP. */
export function sipFutureValue(/** @type {number} */ monthly, /** @type {number} */ ratePct, /** @type {number} */ years) {
  const n = Math.round(years * 12);
  const i = monthlyRate(ratePct);
  if (n <= 0) return 0;
  if (i === 0) return monthly * n;
  return monthly * ((Math.pow(1 + i, n) - 1) / i) * (1 + i);
}

/** Monthly SIP needed to reach `target` in `years`. */
export function sipNeeded(/** @type {number} */ target, /** @type {number} */ ratePct, /** @type {number} */ years) {
  const n = Math.round(years * 12);
  if (n <= 0 || target <= 0) return 0;
  const i = monthlyRate(ratePct);
  if (i === 0) return target / n;
  return target / (((Math.pow(1 + i, n) - 1) / i) * (1 + i));
}

/** Future value of a one-time investment, compounded yearly. */
export function lumpsumFutureValue(/** @type {number} */ amount, /** @type {number} */ ratePct, /** @type {number} */ years) {
  return amount * Math.pow(1 + ratePct / 100, years);
}

/** What a cost today will be after `years` of inflation. */
export function inflate(/** @type {number} */ cost, /** @type {number} */ inflationPct, /** @type {number} */ years) {
  return cost * Math.pow(1 + inflationPct / 100, years);
}

/** Lump sum to invest today to reach `target` in `years`. */
export function presentValue(/** @type {number} */ target, /** @type {number} */ ratePct, /** @type {number} */ years) {
  return target / Math.pow(1 + ratePct / 100, years);
}

/**
 * @typedef {{ year: number, invested: number, value: number, real?: number }} Row
 */

/** Year-by-year SIP growth, for the chart and table. */
export function sipSchedule(/** @type {number} */ monthly, /** @type {number} */ ratePct, /** @type {number} */ years) {
  /** @type {Row[]} */
  const rows = [];
  for (let y = 1; y <= Math.round(years); y++) {
    rows.push({ year: y, invested: monthly * 12 * y, value: sipFutureValue(monthly, ratePct, y) });
  }
  return rows;
}

/** Year-by-year lump sum growth. */
export function lumpsumSchedule(/** @type {number} */ amount, /** @type {number} */ ratePct, /** @type {number} */ years) {
  /** @type {Row[]} */
  const rows = [];
  for (let y = 1; y <= Math.round(years); y++) {
    rows.push({ year: y, invested: amount, value: lumpsumFutureValue(amount, ratePct, y) });
  }
  return rows;
}

/**
 * What a future amount is worth in today's money, after `years` of inflation.
 * ₹11,61,695 in 10 years at 6% inflation buys what about ₹6,48,700 buys today.
 */
export function realValue(/** @type {number} */ amount, /** @type {number} */ inflationPct, /** @type {number} */ years) {
  return amount / Math.pow(1 + inflationPct / 100, years);
}

/** Add the inflation-adjusted value to each year of a schedule. */
const withReal = (/** @type {Row[]} */ rows, /** @type {number} */ inflation) =>
  rows.map((r) => ({ ...r, real: realValue(r.value, inflation, r.year) }));

/** SIP calculator, with the result also shown in today's money. */
export function sipPlan({ amount, rate, years, inflation = 0 }) {
  const value = sipFutureValue(amount, rate, years);
  const invested = amount * Math.round(years * 12);
  return {
    invested,
    value,
    gains: value - invested,
    real: realValue(value, inflation, years),
    schedule: withReal(sipSchedule(amount, rate, years), inflation),
  };
}

/** Lump sum calculator, with the result also shown in today's money. */
export function lumpsumPlan({ amount, rate, years, inflation = 0 }) {
  const value = lumpsumFutureValue(amount, rate, years);
  return {
    invested: amount,
    value,
    gains: value - amount,
    real: realValue(value, inflation, years),
    schedule: withReal(lumpsumSchedule(amount, rate, years), inflation),
  };
}

/** Kids education / kids marriage: inflate the cost, then solve for the SIP. */
export function goalPlan({ cost, years, inflation, rate }) {
  const futureCost = inflate(cost, inflation, years);
  const sip = sipNeeded(futureCost, rate, years);
  return {
    futureCost,
    sip,
    lumpsum: presentValue(futureCost, rate, years),
    invested: sip * Math.round(years * 12),
    schedule: sipSchedule(sip, rate, years),
  };
}

/**
 * Retirement: corpus needed at retirement to pay inflation-rising expenses for
 * every year of retirement (withdrawn at the start of each year) while the
 * remainder earns `postRate`. Then the SIP that builds that corpus.
 */
export function retirementPlan({ age, retireAge, lifeExpectancy, expense, inflation, rate, postRate }) {
  const yearsToRetire = Math.max(0, retireAge - age);
  const yearsInRetirement = Math.max(0, lifeExpectancy - retireAge);
  const monthlyExpenseAtRetirement = inflate(expense, inflation, yearsToRetire);
  const firstYearExpense = monthlyExpenseAtRetirement * 12;

  // Real (inflation-adjusted) return after retirement.
  const real = (1 + postRate / 100) / (1 + inflation / 100) - 1;
  let corpus;
  if (yearsInRetirement === 0) corpus = 0;
  else if (Math.abs(real) < 1e-9) corpus = firstYearExpense * yearsInRetirement;
  else corpus = firstYearExpense * ((1 - Math.pow(1 + real, -yearsInRetirement)) / real) * (1 + real);

  const sip = yearsToRetire > 0 ? sipNeeded(corpus, rate, yearsToRetire) : 0;
  return {
    yearsToRetire,
    yearsInRetirement,
    monthlyExpenseAtRetirement,
    corpus,
    sip,
    lumpsum: yearsToRetire > 0 ? presentValue(corpus, rate, yearsToRetire) : corpus,
    invested: sip * yearsToRetire * 12,
    schedule: sipSchedule(sip, rate, yearsToRetire),
  };
}

/**
 * Tax saved on an eligible (ELSS / 80C) investment: slab rate plus cess under the old regime.
 * The new regime doesn't allow this deduction, so it saves nothing there (regime 1 = new).
 */
export function taxSaving({ amount, slab, limit, cess, regime = 0 }) {
  if (regime === 1) return { eligible: 0, taxSaved: 0, overLimit: 0, isNew: true };
  const eligible = Math.max(0, Math.min(amount, limit));
  const taxSaved = eligible * (slab / 100) * (1 + cess / 100);
  return { eligible, taxSaved, overLimit: Math.max(0, amount - limit), isNew: false };
}

// ---- Income tax for salaried employees: old and new regime ---------------
// All rates, slabs and limits come from `rules` (src/_data/calculators.json -> incomeTax.rules),
// so a new Budget only means editing that file.

/**
 * @typedef {Array<[number | null, number]>} Slabs   [upper limit (null = no limit), rate]
 * @typedef {{ standardDeduction: number, rebateLimit: number, rebateMax: number, marginalRelief: boolean, slabs: Record<string, Slabs> }} RegimeRules
 * @typedef {{ cess: number, surcharge: Array<[number, number]>, surchargeCapNew: number, caps: Record<string, number>, old: RegimeRules, new: RegimeRules }} TaxRules
 */

/** Tax on `income` across progressive slabs. */
export function slabTax(/** @type {number} */ income, /** @type {Slabs} */ slabs) {
  let tax = 0;
  let lower = 0;
  for (const [upTo, rate] of slabs) {
    if (income <= lower) break;
    const top = upTo == null ? income : Math.min(income, upTo);
    tax += (top - lower) * rate;
    lower = upTo == null ? Infinity : upTo;
  }
  return tax;
}

/**
 * The same calculation, one row per slab: the slab's range, its rate, how much of
 * `income` falls in it and the tax on that part. Every slab is listed, even unused ones.
 * @returns {Array<{ from: number, to: number | null, rate: number, amount: number, tax: number }>}
 */
export function slabBreakdown(/** @type {number} */ income, /** @type {Slabs} */ slabs) {
  let from = 0;
  return slabs.map(([to, rate]) => {
    const top = to == null ? income : Math.min(income, to);
    const amount = Math.max(0, top - from);
    const row = { from, to, rate, amount, tax: amount * rate };
    from = to == null ? from : to;
    return row;
  });
}

/**
 * Tax under one regime: slab tax, rebate (with marginal relief where the regime has it),
 * surcharge (with marginal relief at each threshold), then health and education cess.
 * @param {number} taxable
 * @param {RegimeRules} r
 * @param {string} ageKey
 * @param {TaxRules} rules
 * @param {"old" | "new"} regime
 */
function regimeTax(taxable, r, ageKey, rules, regime) {
  const slabs = r.slabs[ageKey] ?? r.slabs.below60;
  const base = (/** @type {number} */ x) => slabTax(x, slabs);
  const tax = base(taxable);

  // Rebate: no tax up to the limit; just above it, tax can't exceed the income over the limit.
  let rebate = 0;
  if (taxable <= r.rebateLimit) rebate = Math.min(tax, r.rebateMax);
  else if (r.marginalRelief && tax > taxable - r.rebateLimit) rebate = tax - (taxable - r.rebateLimit);
  const afterRebate = tax - rebate;

  // Surcharge on high incomes, with marginal relief so crossing a threshold never costs more than the extra income.
  const bands = rules.surcharge.map(([t, rate]) => [t, regime === "new" ? Math.min(rate, rules.surchargeCapNew) : rate]);
  let surcharge = 0;
  for (let i = bands.length - 1; i >= 0; i--) {
    const [threshold, rate] = bands[i];
    if (taxable <= threshold) continue;
    surcharge = afterRebate * rate;
    const prevRate = i > 0 ? bands[i - 1][1] : 0;
    const ceiling = base(threshold) * (1 + prevRate) + (taxable - threshold);
    if (afterRebate + surcharge > ceiling) surcharge = Math.max(0, ceiling - afterRebate);
    break;
  }

  const cess = ((afterRebate + surcharge) * rules.cess) / 100;
  const total = Math.round((afterRebate + surcharge + cess) / 10) * 10; // rounded to the nearest ₹10
  return { taxable, slabs: slabBreakdown(taxable, slabs), slabTax: tax, rebate, tax: afterRebate, surcharge, cess, total };
}

/**
 * Income tax for a salaried person under both regimes.
 * Old regime: ₹50,000-style standard deduction plus the deductions entered (each capped by its limit).
 * New regime: standard deduction only.
 */
export function incomeTax({
  salary, otherIncome = 0, age = 0, c80 = 0, d80 = 0, hra = 0, homeLoan = 0, nps = 0, otherDeductions = 0,
  /** @type {TaxRules} */ rules,
}) {
  const ageKey = ["below60", "senior", "superSenior"][age] ?? "below60";
  const gross = Math.max(0, salary) + Math.max(0, otherIncome);
  const caps = rules.caps;

  const oldStandard = Math.min(rules.old.standardDeduction, salary);
  const oldDeductions =
    Math.min(c80, caps.c80) + Math.min(d80, caps.d80) + Math.min(hra, salary) +
    Math.min(homeLoan, caps.homeLoan) + Math.min(nps, caps.nps) + Math.max(0, otherDeductions);
  const oldTaxable = Math.max(0, gross - oldStandard - oldDeductions);
  const oldRegime = { gross, standardDeduction: oldStandard, deductions: oldDeductions, ...regimeTax(oldTaxable, rules.old, ageKey, rules, "old") };

  const newStandard = Math.min(rules.new.standardDeduction, salary);
  const newTaxable = Math.max(0, gross - newStandard);
  const newRegime = { gross, standardDeduction: newStandard, deductions: 0, ...regimeTax(newTaxable, rules.new, "below60", rules, "new") };

  const diff = oldRegime.total - newRegime.total;
  return {
    old: oldRegime,
    new: newRegime,
    better: diff > 0 ? "new" : diff < 0 ? "old" : "same",
    saving: Math.abs(diff),
  };
}

// ---- Formatting -------------------------------------------------------

const inrFormatter = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });

/** 1250000 -> "₹12,50,000" */
export function formatINR(/** @type {number} */ n) {
  return `₹${inrFormatter.format(Math.round(n))}`;
}

/** Plain Indian grouping without the symbol: 1250000 -> "12,50,000" */
export function formatNumber(/** @type {number} */ n) {
  return inrFormatter.format(Math.round(n));
}

/** Short form for chart axes: ₹50K, ₹12.5L, ₹1.2Cr */
export function formatCompact(/** @type {number} */ n) {
  const abs = Math.abs(n);
  const trim = (/** @type {number} */ v) => (v >= 100 ? v.toFixed(0) : v.toFixed(1).replace(/\.0$/, ""));
  if (abs >= 1e7) return `₹${trim(n / 1e7)}Cr`;
  if (abs >= 1e5) return `₹${trim(n / 1e5)}L`;
  if (abs >= 1e3) return `₹${trim(n / 1e3)}K`;
  return `₹${Math.round(n)}`;
}

/** Long words for big figures, read alongside the digits: 12500000 -> "1.25 crore" */
export function formatWords(/** @type {number} */ n) {
  if (n >= 1e7) return `${(n / 1e7).toFixed(2).replace(/\.?0+$/, "")} crore`;
  if (n >= 1e5) return `${(n / 1e5).toFixed(2).replace(/\.?0+$/, "")} lakh`;
  return "";
}

/** Parse "12,50,000" or "₹ 5,000" or "12.5" into a number (NaN if empty). */
export function parseAmount(/** @type {string} */ text) {
  const cleaned = String(text).replace(/[^\d.]/g, "");
  return cleaned === "" ? NaN : Number(cleaned);
}
