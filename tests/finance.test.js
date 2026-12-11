// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  sipFutureValue,
  sipNeeded,
  lumpsumFutureValue,
  inflate,
  presentValue,
  sipPlan,
  lumpsumPlan,
  realValue,
  goalPlan,
  retirementPlan,
  taxSaving,
  slabTax,
  slabBreakdown,
  incomeTax,
  hraExemption,
  OLD_DEDUCTIONS,
  formatINR,
  formatCompact,
  formatWords,
  parseAmount,
} from "../src/assets/js/calculators/finance.js";

const near = (actual, expected, tolerance = 1) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `expected ${expected}, got ${actual}`);

test("SIP future value matches the standard formula", () => {
  // ₹5,000 a month, 12% a year, 10 years -> about ₹11.6 lakh (widely published figure: 11,61,695)
  near(sipFutureValue(5000, 12, 10), 1161695, 2);
  // Zero return: just the sum of instalments
  assert.equal(sipFutureValue(1000, 0, 2), 24000);
  assert.equal(sipFutureValue(1000, 12, 0), 0);
});

test("SIP needed is the inverse of SIP future value", () => {
  const target = sipFutureValue(7500, 11, 15);
  near(sipNeeded(target, 11, 15), 7500, 0.01);
  assert.equal(sipNeeded(0, 12, 10), 0);
  near(sipNeeded(120000, 0, 10), 1000, 0.001);
});

test("lump sum, inflation and present value", () => {
  near(lumpsumFutureValue(100000, 12, 10), 310585, 1);
  near(inflate(1500000, 8, 12), 3777255, 1);
  near(presentValue(lumpsumFutureValue(50000, 9, 7), 9, 7), 50000, 0.01);
});

test("SIP plan totals add up", () => {
  const p = sipPlan({ amount: 5000, rate: 12, years: 10 });
  assert.equal(p.invested, 600000);
  near(p.value - p.invested, p.gains, 0.001);
  assert.equal(p.schedule.length, 10);
  near(p.schedule.at(-1).value, p.value, 0.001);
});

test("inflation-adjusted value (today's money)", () => {
  // ₹11,61,695 after 10 years at 6% inflation is worth 11,61,695 / 1.06^10 today.
  const p = sipPlan({ amount: 5000, rate: 12, years: 10, inflation: 6 });
  near(p.real, 1161695 / Math.pow(1.06, 10), 2);
  near(p.real, 648685, 1);
  // Each year of the schedule is deflated by its own number of years.
  near(p.schedule[0].real, p.schedule[0].value / 1.06, 0.001);
  near(p.schedule.at(-1).real, p.real, 0.001);
  // With no inflation, today's money equals the future value.
  assert.equal(sipPlan({ amount: 5000, rate: 12, years: 10 }).real, p.value);
  // Lump sum: ₹1,00,000 at 12% for 10 years, in today's money at 6% inflation.
  const l = lumpsumPlan({ amount: 100000, rate: 12, years: 10, inflation: 6 });
  near(l.real, 310585 / Math.pow(1.06, 10), 1);
  near(realValue(106, 6, 1), 100, 1e-9);
});

test("goal plan reaches the inflated cost", () => {
  const g = goalPlan({ cost: 1500000, years: 12, inflation: 8, rate: 12 });
  near(g.futureCost, 3777255, 1);
  near(sipFutureValue(g.sip, 12, 12), g.futureCost, 1);
});

test("retirement corpus covers inflation-rising expenses", () => {
  const r = retirementPlan({ age: 30, retireAge: 60, lifeExpectancy: 85, expense: 40000, inflation: 6, rate: 12, postRate: 7 });
  assert.equal(r.yearsToRetire, 30);
  assert.equal(r.yearsInRetirement, 25);
  near(r.monthlyExpenseAtRetirement, 40000 * Math.pow(1.06, 30), 1);

  // Simulate the retirement years: withdraw at the start of each year, grow the rest.
  let pot = r.corpus;
  let yearly = r.monthlyExpenseAtRetirement * 12;
  for (let y = 0; y < 25; y++) {
    pot -= yearly;
    pot *= 1.07;
    yearly *= 1.06;
  }
  near(pot, 0, 5); // the corpus runs out exactly at life expectancy

  near(sipFutureValue(r.sip, 12, 30), r.corpus, 5);
});

test("retirement edge cases do not break", () => {
  const already = retirementPlan({ age: 62, retireAge: 60, lifeExpectancy: 85, expense: 30000, inflation: 6, rate: 12, postRate: 7 });
  assert.equal(already.yearsToRetire, 0);
  assert.equal(already.sip, 0);
  const none = retirementPlan({ age: 30, retireAge: 60, lifeExpectancy: 60, expense: 30000, inflation: 6, rate: 12, postRate: 7 });
  assert.equal(none.corpus, 0);
  const zeroReal = retirementPlan({ age: 30, retireAge: 60, lifeExpectancy: 70, expense: 10000, inflation: 6, rate: 12, postRate: 6 });
  near(zeroReal.corpus, zeroReal.monthlyExpenseAtRetirement * 12 * 10, 1);
});

test("tax saving respects the limit and adds cess", () => {
  const t = taxSaving({ amount: 200000, slab: 30, limit: 150000, cess: 4 });
  assert.equal(t.eligible, 150000);
  near(t.taxSaved, 46800, 0.001);
  assert.equal(t.overLimit, 50000);
  assert.equal(taxSaving({ amount: 50000, slab: 5, limit: 150000, cess: 4 }).taxSaved, 2600);
});

// The income tax tests use the same rules file the website uses.
const { incomeTax: itData } = JSON.parse(readFileSync(new URL("../src/_data/calculators.json", import.meta.url), "utf8"));
const rules = itData.rules;
const tax = (o) => incomeTax({ rules, ...o });

test("income tax rules can go in the page's single-quoted data-consts attribute", () => {
  assert.ok(!JSON.stringify(rules).includes("'"), "an apostrophe in incomeTax.rules breaks the calculator on the page");
});

test("tax saving is zero under the new regime", () => {
  const t = taxSaving({ amount: 150000, slab: 30, limit: 150000, cess: 4, regime: 1 });
  assert.equal(t.taxSaved, 0);
  assert.equal(t.isNew, true);
});

test("slab tax adds each band", () => {
  // New regime, ₹13,00,000 taxable: 0 + 20,000 + 40,000 + 15,000 = 75,000
  assert.equal(slabTax(1300000, rules.new.slabs.below60), 75000);
  // Old regime, ₹8,00,000 taxable: 12,500 + 60,000 = 72,500
  assert.equal(slabTax(800000, rules.old.slabs.below60), 72500);
});

test("slab-wise breakdown lists every slab and adds up", () => {
  // New regime, ₹13,00,000 taxable: 4L nil, 4L at 5%, 4L at 10%, 1L at 15%, then nothing
  const rows = slabBreakdown(1300000, rules.new.slabs.below60);
  assert.equal(rows.length, rules.new.slabs.below60.length);
  assert.deepEqual(rows.map((r) => r.amount), [400000, 400000, 400000, 100000, 0, 0, 0]);
  assert.deepEqual(rows.map((r) => r.tax), [0, 20000, 40000, 15000, 0, 0, 0]);
  assert.deepEqual([rows[0].from, rows[0].to, rows[6].from, rows[6].to], [0, 400000, 2400000, null]);
  // The rows always add up to the taxable income and the slab tax, for both regimes and all ages
  for (const income of [0, 250000, 777777, 1500000, 6000000]) {
    for (const slabs of [...Object.values(rules.old.slabs), rules.new.slabs.below60]) {
      const b = slabBreakdown(income, slabs);
      near(b.reduce((s, r) => s + r.amount, 0), income, 0.001);
      near(b.reduce((s, r) => s + r.tax, 0), slabTax(income, slabs), 0.001);
    }
  }
  // The calculator result carries the breakdown, matching its slab tax
  const r = tax({ salary: 1375000 });
  near(r.new.slabs.reduce((s, x) => s + x.tax, 0), r.new.slabTax, 0.001);
});

test("new regime: no tax up to ₹12 lakh taxable (₹12.75 lakh salary)", () => {
  const r = tax({ salary: 1275000, c80: 0, d80: 0 });
  assert.equal(r.new.taxable, 1200000);
  assert.equal(r.new.total, 0);
});

test("new regime: marginal relief just above ₹12 lakh", () => {
  // ₹12,10,000 taxable: slab tax 61,500, but tax can't exceed the 10,000 over the limit; + 4% cess = 10,400
  const r = tax({ salary: 1285000 });
  assert.equal(r.new.taxable, 1210000);
  assert.equal(r.new.tax, 10000);
  assert.equal(r.new.total, 10400);
  // ₹13,00,000 taxable: no relief needed; 75,000 + 3,000 cess
  assert.equal(tax({ salary: 1375000 }).new.total, 78000);
});

test("old regime with 80C and the rebate", () => {
  // ₹10,00,000 salary - 50,000 standard - 1,50,000 80C = 8,00,000 taxable -> 72,500 + 2,900 cess
  const r = tax({ salary: 1000000, c80: 150000 });
  assert.equal(r.old.taxable, 800000);
  assert.equal(r.old.total, 75400);
  // ₹5,00,000 taxable: rebate wipes out the tax
  assert.equal(tax({ salary: 550000 }).old.total, 0);
  // Deductions are capped: 80C over ₹1.5 lakh doesn't count
  assert.equal(tax({ salary: 1000000, c80: 400000 }).old.taxable, 800000);
});

test("senior citizens get a higher exemption under the old regime", () => {
  const young = tax({ salary: 800000, age: 0 }).old.total;
  const senior = tax({ salary: 800000, age: 1 }).old.total;
  assert.ok(senior < young);
  assert.equal(young - senior, Math.round((50000 * 0.05 * 1.04) / 10) * 10);
});

test("surcharge has marginal relief at ₹50 lakh", () => {
  // New regime, ₹50,10,000 taxable: tax 10,83,000; surcharge capped so tax + surcharge <= 10,80,000 + 10,000
  const r = tax({ salary: 5085000 });
  assert.equal(r.new.taxable, 5010000);
  assert.equal(r.new.tax, 1083000);
  assert.equal(r.new.surcharge, 7000);
  // Well above the threshold, the full 10% applies
  assert.equal(tax({ salary: 6075000 }).new.surcharge, 138000);
});

test("the comparison picks the cheaper regime", () => {
  const r = tax({ salary: 1500000, c80: 150000, d80Self: 25000 });
  assert.equal(r.better, r.old.total > r.new.total ? "new" : "old");
  assert.equal(r.saving, Math.abs(r.old.total - r.new.total));
});

test("rules match the Finance Act 2026 and the Income-tax Act 2025 (tax year 2026-27)", () => {
  // Section 202 (new regime) and First Schedule Part I-B (old regime)
  assert.deepEqual(rules.new.slabs.below60, [[400000, 0], [800000, 0.05], [1200000, 0.1], [1600000, 0.15], [2000000, 0.2], [2400000, 0.25], [null, 0.3]]);
  assert.deepEqual(rules.old.slabs.below60, [[250000, 0], [500000, 0.05], [1000000, 0.2], [null, 0.3]]);
  assert.equal(rules.old.slabs.senior[0][0], 300000);
  assert.equal(rules.old.slabs.superSenior[0][0], 500000);
  // Section 19 standard deduction, section 156 rebate
  assert.deepEqual([rules.new.standardDeduction, rules.old.standardDeduction], [75000, 50000]);
  assert.deepEqual([rules.new.rebateLimit, rules.new.rebateMax, rules.old.rebateLimit, rules.old.rebateMax], [1200000, 60000, 500000, 12500]);
  // Sections 123, 124, 126, 22, 153
  assert.deepEqual(rules.caps, {
    c80: 150000, npsOwn: 50000, d80Self: 25000, d80SelfSenior: 50000, d80Parents: 25000, d80ParentsSenior: 50000,
    homeLoan: 200000, savingsInterest: 10000, savingsInterestSenior: 50000,
  });
  assert.deepEqual(rules.employerNps, { old: 0.1, oldGovt: 0.14, new: 0.14 });
  assert.equal(rules.cess, 4);
});

test("HRA exemption is the least of the three amounts", () => {
  // Basic + DA 5,00,000, HRA 2,50,000, rent 4,00,000: rent - 10% = 3,50,000; 50% = 2,50,000; 40% = 2,00,000
  assert.equal(hraExemption({ basic: 500000, hraReceived: 250000, rent: 400000, metro: true, rules }), 250000);
  assert.equal(hraExemption({ basic: 500000, hraReceived: 250000, rent: 400000, metro: false, rules }), 200000);
  // Rent paid is the limit: 2,40,000 - 60,000 = 1,80,000
  assert.equal(hraExemption({ basic: 600000, hraReceived: 300000, rent: 240000, metro: true, rules }), 180000);
  // Rent below 10% of basic, or no HRA: nothing is exempt
  assert.equal(hraExemption({ basic: 600000, hraReceived: 300000, rent: 50000, metro: true, rules }), 0);
  assert.equal(hraExemption({ basic: 600000, hraReceived: 0, rent: 300000, metro: true, rules }), 0);
  // In the calculator: the 50% cities (city 1 or 2) and the rest (city 0)
  const base = { salary: 1200000, basic: 500000, hraReceived: 250000, rent: 400000 };
  assert.equal(tax({ ...base, city: 2 }).old.items.hra, 250000);
  assert.equal(tax({ ...base, city: 0 }).old.items.hra, 200000);
  // HRA doesn't count under the new regime
  assert.equal(tax({ ...base, city: 2 }).new.total, tax({ salary: 1200000 }).new.total);
});

test("employer's NPS contribution counts in both regimes, within its limit", () => {
  // Basic + DA 10,00,000; employer pays 1,50,000: new regime 14% = 1,40,000; old regime 10% = 1,00,000 (14% for government)
  const r = tax({ salary: 2000000, basic: 1000000, employerNps: 150000 });
  assert.equal(r.new.deductions, 140000);
  assert.equal(r.new.taxable, 2000000 - 75000 - 140000);
  assert.equal(r.old.items.employerNps, 100000);
  assert.equal(tax({ salary: 2000000, basic: 1000000, employerNps: 150000, govtEmployer: 1 }).old.items.employerNps, 140000);
  // It saves tax in the new regime too
  assert.ok(r.newEmployerNpsSaves > 0);
  assert.equal(r.newEmployerNpsSaves, tax({ salary: 2000000, basic: 1000000 }).new.total - r.new.total);
});

test("old regime deductions keep to their limits", () => {
  const items = (o) => tax({ salary: 1500000, ...o }).old.items;
  assert.equal(items({ c80: 400000 }).c80, 150000);
  assert.equal(items({ npsOwn: 80000 }).npsOwn, 50000);
  // Health insurance: ₹25,000 for you and family, ₹50,000 if you are 60 or older; the same for parents
  assert.equal(items({ d80Self: 40000 }).d80Self, 25000);
  assert.equal(items({ d80Self: 40000, age: 1 }).d80Self, 40000);
  assert.equal(items({ d80Parents: 60000 }).d80Parents, 25000);
  assert.equal(items({ d80Parents: 60000, parentsSenior: 1 }).d80Parents, 50000);
  assert.equal(items({ homeLoan: 350000 }).homeLoan, 200000);
  // Education loan interest and other deductions have no fixed limit
  assert.equal(items({ eduLoan: 300000 }).eduLoan, 300000);
  assert.equal(items({ otherDeductions: 120000 }).otherDeductions, 120000);
  // Savings interest: ₹10,000 (₹50,000 of any deposit interest at 60+), and only if it is in the income entered
  assert.equal(items({ otherIncome: 8000, savingsInterest: 12000 }).savingsInterest, 8000);
  assert.equal(items({ otherIncome: 30000, savingsInterest: 12000 }).savingsInterest, 10000);
  assert.equal(items({ otherIncome: 60000, savingsInterest: 60000, age: 1 }).savingsInterest, 50000);
  // None of them changes the new regime
  const all = { c80: 150000, npsOwn: 50000, d80Self: 25000, d80Parents: 25000, homeLoan: 200000, eduLoan: 50000, otherDeductions: 10000 };
  assert.equal(tax({ salary: 1500000, ...all }).new.total, tax({ salary: 1500000 }).new.total);
  // The old regime total adds them all up
  const r = tax({ salary: 1500000, ...all });
  assert.equal(r.old.deductions, OLD_DEDUCTIONS.reduce((s, k) => s + r.old.items[k], 0));
  assert.equal(r.old.taxable, 1500000 - 50000 - r.old.deductions);
});

test("each deduction shows the tax it saves on its own", () => {
  // ₹15 lakh salary: all of the ₹1,50,000 falls in the 30% slab, so it saves 45,000 + 4% cess = 46,800
  const r = tax({ salary: 1500000, c80: 150000 });
  assert.equal(r.saves.c80, 46800);
  assert.equal(r.saves.npsOwn, 0);
  assert.equal(r.deductionsSave, 46800);
  // Two deductions: each one's saving is measured with the other still claimed
  const two = tax({ salary: 1500000, c80: 150000, npsOwn: 50000 });
  assert.equal(two.saves.npsOwn, 15600);
  assert.equal(two.deductionsSave, 62400);
});

test("break-even: the deductions at which the old regime starts to cost less", () => {
  // ₹15 lakh salary: new regime ₹97,500. The old regime matches it at about ₹5.44 lakh of deductions.
  const r = tax({ salary: 1500000 });
  assert.equal(r.better, "new");
  near(r.breakEven, 543750, 50);
  const at = tax({ salary: 1500000, otherDeductions: r.breakEven });
  const below = tax({ salary: 1500000, otherDeductions: r.breakEven - 1 });
  assert.ok(at.old.total <= at.new.total);
  assert.ok(below.old.total > below.new.total);
  // ₹6 lakh salary: no tax in the new regime; the old regime gets there once ₹50,000 of deductions bring taxable income to ₹5 lakh
  assert.equal(tax({ salary: 600000 }).new.total, 0);
  assert.equal(tax({ salary: 600000 }).breakEven, 50000);
  // When the old regime already costs no more without deductions, the break-even is zero
  assert.equal(tax({ salary: 300000 }).breakEven, 0);
});

test("Indian number formatting", () => {
  assert.equal(formatINR(1250000), "₹12,50,000");
  assert.equal(formatINR(999.6), "₹1,000");
  assert.equal(formatCompact(50000), "₹50K");
  assert.equal(formatCompact(1250000), "₹12.5L");
  assert.equal(formatCompact(12000000), "₹1.2Cr");
  assert.equal(formatWords(12500000), "1.25 crore");
  assert.equal(formatWords(1500000), "15 lakh");
  assert.equal(parseAmount("₹ 12,50,000"), 1250000);
  assert.ok(Number.isNaN(parseAmount("")));
});
