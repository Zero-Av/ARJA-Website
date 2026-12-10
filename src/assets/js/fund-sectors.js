// @ts-check
/**
 * Sectors and themes for SEBI's "Sectoral/Thematic" category. SEBI puts about 250 funds in that one
 * category although they invest in very different things (banks, pharma companies, technology,
 * business-cycle strategies...). To compare like with like, the Fund returns page groups them here.
 *
 * Each fund's benchmark decides first, because it names the sector exactly ("Nifty Financial Services
 * TRI"). Funds measured against a broad index (Nifty 500, BSE 200) show their theme only in their
 * name, so the name decides next, with the fund house's name taken off the front first ("quant
 * Healthcare Fund" is not a quant fund, "Bank of India Consumption Fund" is not a banking fund).
 * Rules are tried in this order and the first match wins; a fund that matches none is "Other themes".
 * The grouping is ours, not SEBI's or AMFI's, and the page says so.
 */

/** @typedef {{ id: string, name: string, kind: "sector" | "theme", bench?: RegExp, words?: RegExp }} Sector */

/** @type {Sector[]} */
export const SECTORS = [
  // Sectors: the fund holds companies from one part of the economy.
  { id: "banking", name: "Banking and financial services", kind: "sector", bench: /financial|bankex|\bbank\b/i, words: /\bbank(s|ing)?\b|financial|\bbfsi\b/i },
  { id: "healthcare", name: "Pharma and healthcare", kind: "sector", bench: /health|pharma/i, words: /health|pharma/i },
  { id: "technology", name: "Technology", kind: "sector", bench: /\bteck\b|\bnifty it\b|technology/i, words: /tech|teck|digital/i },
  { id: "consumption", name: "Consumption", kind: "sector", bench: /consumption|fmcg|rural/i, words: /consum|fmcg|rural/i },
  { id: "infrastructure", name: "Infrastructure and housing", kind: "sector", bench: /infra|housing|realty/i, words: /infra|housing|realty|real estate|t\.?i\.?g\.?e\.?r|build india/i },
  { id: "manufacturing", name: "Manufacturing and defence", kind: "sector", bench: /manufactur|defence/i, words: /manufactur|defence/i },
  { id: "energy", name: "Energy and commodities", kind: "sector", bench: /energy|commodit|\boil\b|metal|natural resources/i, words: /energy|commodit|resources|\bcomma\b|\bpower\b|metal/i },
  { id: "transport", name: "Auto, transport and logistics", kind: "sector", bench: /transport|logistic|\bauto\b/i, words: /transport|logistic|\bauto(motive)?\b/i },
  { id: "psu", name: "PSU", kind: "sector", bench: /\bpsu\b|\bc?pse\b/i, words: /\bpsu\b|\bpse\b/i },
  { id: "mnc", name: "MNC", kind: "sector", bench: /\bmnc\b/i, words: /\bmnc\b/i },
  { id: "services", name: "Services and exports", kind: "sector", bench: /services/i, words: /services|export/i },
  // Themes and strategies: the fund picks across sectors by a theme or a rule.
  { id: "cycle", name: "Business cycle and sector rotation", kind: "theme", words: /business cycles?|sector rotation/i },
  { id: "innovation", name: "Innovation", kind: "theme", words: /innovat|pioneer/i },
  { id: "momentum", name: "Momentum", kind: "theme", bench: /momentum/i, words: /momentum/i },
  { id: "factor", name: "Quant, quality and factor", kind: "theme", bench: /quality|low vol/i, words: /\bquant\b|quantamental|factor|quality|minimum variance|low vol/i },
  { id: "esg", name: "ESG and ethical", kind: "theme", bench: /\besg\b|shariah/i, words: /\besg\b|ethical|shariah/i },
  // "S&P BSE 500" was the old name of an Indian index, so S&P only counts when BSE doesn't follow.
  { id: "international", name: "International", kind: "theme", bench: /msci|s&p (?!bse)|japan|taiwan|hang seng|nasdaq|global/i, words: /international|global|overseas|\bus\b|japan|taiwan|\basian?\b|china|world/i },
  { id: "conglomerate", name: "Conglomerates", kind: "theme", bench: /conglomerate|business groups/i, words: /conglomerate/i },
  { id: "opportunities", name: "Special opportunities", kind: "theme", words: /opportunit/i },
  { id: "other", name: "Other themes", kind: "theme" },
];

/** Sector or theme name by id ("" for an unknown id). */
export const sectorName = (/** @type {string} */ id) => SECTORS.find((s) => s.id === id)?.name ?? "";

/**
 * The sector or theme of a sectoral/thematic fund.
 * @param {string} name the fund's name, e.g. "quant Healthcare Fund"
 * @param {string | null | undefined} benchmark e.g. "NIFTY Healthcare TRI" (missing for some new funds)
 * @param {string} [amc] the fund house's short name, e.g. "quant", taken off the front of the name
 * @returns {string} a SECTORS id
 */
export function sectorOf(name, benchmark, amc = "") {
  const rest = amc && name.toLowerCase().startsWith(amc.toLowerCase()) ? name.slice(amc.length) : name;
  if (benchmark) {
    for (const s of SECTORS) if (s.bench?.test(benchmark)) return s.id;
  }
  for (const s of SECTORS) if (s.words?.test(rest)) return s.id;
  return "other";
}
