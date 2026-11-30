// @ts-check
// Site-wide behaviour, loaded on every page. Each module does one job.
import { initHeader } from "./modules/header.js";
import { initReveal } from "./modules/reveal.js";
import { initCounters } from "./modules/counters.js";
import { initMarquee, initQuoteDots, initWhatsApp } from "./modules/widgets.js";

/** @type {any} */ (window).__arja = true; // tells the head script that JS is running

initHeader();
initReveal();
initCounters();
initMarquee();
initQuoteDots();
initWhatsApp();
