// Run with: npm test
// Sector grouping of sectoral/thematic funds on the Fund returns page. The cases are real funds
// from AMFI's data (Dec 2026) that are easy to get wrong, plus a few made-up ones for rules that no
// current fund needs yet.
import { test } from "node:test";
import assert from "node:assert/strict";
import { SECTORS, sectorOf, sectorName } from "../src/assets/js/fund-sectors.js";

test("sector ids are unique and Other themes comes last", () => {
  const ids = SECTORS.map((s) => s.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(ids.at(-1), "other");
  assert.equal(sectorName("banking"), "Banking and financial services");
  assert.equal(sectorName("nope"), "");
});

test("the benchmark decides first", () => {
  const cases = [
    ["Aditya Birla Sun Life Banking and Financial Services Fund", "Nifty Financial Services TRI", "Aditya Birla Sun Life", "banking"],
    ["Taurus Banking & Financial Services Fund", "BSE BANKEX TRI", "Taurus", "banking"],
    ["quant Teck Fund", "Nifty IT TRI", "quant", "technology"],
    ["HDFC Defence Fund", "Nifty India Defence TRI", "HDFC", "manufacturing"],
    ["SBI Automotive Opportunities Fund", "Nifty Auto TRI", "SBI", "transport"],
    ["quant PSU Fund", "Nifty PSE TRI", "quant", "psu"],
    ["SBI Comma Fund", "Nifty Commodities TRI", "SBI", "energy"],
    ["ICICI Prudential Housing Opportunities Fund", "Nifty Housing TRI", "ICICI Prudential", "infrastructure"],
    ["Tata Ethical Fund", "Nifty 500 Shariah TRI", "Tata", "esg"],
    ["ICICI Prudential Quality Fund", "Nifty 200 Quality 30 TRI", "ICICI Prudential", "factor"],
    ["Baroda BNP Paribas Business Conglomerates Fund", "Nifty Conglomerate 50 Index", "Baroda BNP Paribas", "conglomerate"],
    ["Nippon India Taiwan Equity Fund", "Taiwan Capitalization Weighted Stock Index", "Nippon India", "international"],
    ["Edelweiss Recently Listed IPO Fund", "Nifty IPO TRI", "Edelweiss", "other"],
  ];
  for (const [name, bench, amc, want] of cases) assert.equal(sectorOf(name, bench, amc), want, name);
});

test("mixed benchmarks go to the first sector they name", () => {
  assert.equal(
    sectorOf("Bank of India Manufacturing & Infrastructure Fund", "BSE India Manufacturing Total Return Index (TRI) - 50% & BSE India Infrastructure", "Bank of India"),
    "infrastructure",
  );
  assert.equal(
    sectorOf("DSP Natural Resources And New Energy Fund", "35% BSE Oil & Gas Index +30% BSE Metal Index + 35% MSCI World Energy 30% Buffer 10/40 Net Total Return", "DSP"),
    "energy",
  );
  assert.equal(sectorOf("Franklin Asian Equity Fund", "75% MSCI Asia (Ex-Japan) Standard Index + 25% Nifty 500 Index", "Franklin Templeton"), "international");
});

test("the fund house's name is ignored", () => {
  // "Bank of India" and "quant" are fund houses, not themes.
  assert.equal(sectorOf("Bank of India Business Cycle Fund", "Nifty 500 TRI", "Bank of India"), "cycle");
  assert.equal(sectorOf("quant Business Cycle Fund", "Nifty 500 TRI", "quant"), "cycle");
  assert.equal(sectorOf("quant Momentum Fund", "Nifty 500 TRI", "quant"), "momentum");
  assert.equal(sectorOf("quant Quantamental Fund", "Nifty 200 TRI", "quant"), "factor");
  // Made up: a new fund with no benchmark yet, from a fund house with "Financial" in its name.
  assert.equal(sectorOf("JM Financial Manufacturing Fund", null, "JM Financial"), "manufacturing");
});

test("broad benchmarks: the name decides", () => {
  const cases = [
    ["Axis Business Cycles Fund", "Nifty 500 TRI", "Axis", "cycle"],
    ["Shriram Multi Sector Rotation Fund", "Nifty 500 TRI", "Shriram", "cycle"],
    ["Union Innovation & Opportunities Fund", "Nifty 500 TRI", "Union", "innovation"],
    ["Bandhan Multi-Factor Fund", "BSE 200 TRI", "Bandhan", "factor"],
    ["SBI Equity Minimum Variance Fund", "Nifty 50 TRI", "SBI", "factor"],
    ["ICICI Prudential Exports & Services Fund", "BSE 500 TRI", "ICICI Prudential", "services"],
    ["HSBC India Export Opportunities Fund", "Nifty 500 TRI", "HSBC", "services"],
    ["Franklin India Opportunities Fund", "Nifty 500 TRI", "Franklin Templeton", "opportunities"],
    ["Samco Flexi Cap Fund", "Nifty 500 TRI", "Samco", "other"],
    // Made up: the old name of the BSE 500 must not count as an international index.
    ["Example Business Cycle Fund", "S&P BSE 500 TRI", "Example", "cycle"],
  ];
  for (const [name, bench, amc, want] of cases) assert.equal(sectorOf(name, bench, amc), want, name);
});

test("no benchmark: the name decides", () => {
  assert.equal(sectorOf("Kotak Pioneer Fund", null, "Kotak Mahindra"), "innovation");
  assert.equal(sectorOf("Kotak Services Fund", null, "Kotak Mahindra"), "services");
  assert.equal(sectorOf("Example Pharma Fund", "", "Example"), "healthcare");
});
