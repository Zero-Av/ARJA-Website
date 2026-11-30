# ARJA Investments Services Pvt. Ltd.: Website Build Plan (v4)

Status: **built (first full version).** All 15 pages, 6 calculators and the WhatsApp button are in `src/`; see `README.md` to run and edit it. Open items are listed in README "Before launch".

---

## 0. Decisions locked in (from your answers)

| # | Decision |
|---|---|
| 1 | Company name everywhere (title, header, footer, schema): **ARJA Investments Services Pvt. Ltd.** |
| 2 | **Calculators are built into the site** (6 of them, all in-browser, section 7) |
| 3 | **WhatsApp chat button** on every page, number **+91 90260 68150** (section 8) |
| 4 | I **draw a neutral app mockup**. For photos, see section 6: my sandbox cannot reach Unsplash, Pexels, Pixabay or Pinterest (tested, all blocked), and I won't scrape Pinterest anyway (other people's copyrighted images). Photos come from you, with exact filenames and search terms. |
| 5 | I write **placeholder copy** for SIP, About, Fees and Commission, Disclaimer and How-to pages (section 12), clearly marked `[PLACEHOLDER]` |
| 6 | Testimonials are real, so all 3 are kept **word for word** |

## 1. Goals

- Premium, minimal, trustworthy static website for a mutual fund distributor.
- A first-time investor reaches what they want in **2 clicks**: start investing, try a calculator, learn, or contact you.
- Keep everything that works on the current site. Fix what doesn't.
- **Clean code: every page is its own file**, shared parts are written once (section 9).

## 2. Design direction

**Style:** trust-first minimal corporate, goal-based entry points, calculator-led hero. Cards with soft shadows, lots of white space, subtle motion.

### Colours (taken from your logo file)

Your logo uses a single green, **`#2C7701`**, and white. That is now the brand green (it replaces the guessed green in v2). Contrast of `#2C7701` against white is about 5.6:1, so it passes WCAG AA for text and buttons.

| Token | Use | Value |
|---|---|---|
| `--green-700` | Brand green: buttons, links, icons, logo | `#2C7701` |
| `--green-800` | Button hover/pressed | `#1F5701` |
| `--green-500` | Chart lines, highlights, accents on dark | `#5AA81E` |
| `--green-100` | Soft tints, icon backgrounds | `#EAF3E0` |
| `--white` / `--off-white` | Page / alternate bands | `#FFFFFF` / `#F6F8F4` |
| `--black` / `--grey-600` | Headlines, footer / body text | `#0A0A0A` / `#4A4F47` |

Only white, green and black. The current site's sky blue, navy and teal are gone.

### Typography

One family system. **Poppins** (headings) and **Inter** (body), self-hosted WebP/WOFF2. Your logo wordmark is a heavy slab-style face, so headings are kept bold and plain to avoid fighting it.

### Logo (file received: `Frame_9018.svg`, 467x131)

What it is: a green square with a white "ARJ" arrow monogram, plus a three-line green wordmark "ARJA / Investments / Services". I rendered it to check.

| Use | Asset | Size |
|---|---|---|
| Header (white background) | `arja-logo.svg` (your file as is) | about 48px high (about 171px wide); 40px on mobile |
| Footer (black background) | `arja-logo-white.svg`: same file with the wordmark text recoloured white; the green square stays | same |
| Favicon / app icon | `favicon.svg`: just the green square monogram, cropped from your file | 32px / 180px |
| Social share image | monogram plus name on white | 1200x630 |

I'll keep a clear space around the logo equal to the height of the "A" and never place it on a busy image. All of this comes from your SVG, nothing is redrawn.

## 3. What the current site gives us (reused)

| Item | Value |
|---|---|
| Legal name | ARJA Investments Services Pvt. Ltd. |
| ARN / AMFI Reg. No. | 34180 (registered **16-12-2005**, valid to **15-12-2028**) |
| Address | 230, VIG Market, 1st Floor, Harjinder Nagar Chauraha, Kanpur - 208007 |
| Phone / WhatsApp | +91-9026068150, +91-9415041212 / 9026068150 |
| Email | arjfinancial@gmail.com |
| Footer links | About Us, How to videos, Disclaimer, Fees and Commission, fundlist |
| AMCs | 43 (listed in `src/_data/amcs.json`): 360 ONE, Aditya Birla Sun Life, Axis, Bajaj Finserv, Bandhan, Bank of India, Baroda BNP Paribas, Canara Robeco, DSP, Edelweiss, Franklin Templeton, Groww, HDFC, Helios, HSBC, ICICI Prudential, Invesco, ITI, JM Financial, Kotak Mahindra, LIC, Mahindra Manulife, Mirae Asset, Motilal Oswal, Navi, Nippon India, NJ, Old Bridge, PGIM India, PPFAS, Quant, Quantum, Samco, SBI, Shriram, Sundaram, Tata, Taurus, Trust, Union, UTI, WhiteOak Capital, Zerodha |
| Testimonials | Anant Maurya, Akash Kodesia, Shainkey Singh (verbatim in `testimonials.json`) |

Existing sections carried over: hero ("3 simple steps to buy a MF"), 4 goal calculators, "Reason to invest with us" (4 trust cards), app section (free account, transact online, track 24x7, Play Store / App Store), testimonials, "Ready to start your SIP with us?" contact block.

## 4. Fixes to the current site

| Problem | Fix |
|---|---|
| 8 crowded nav items | 6 items, a "More" dropdown and Sign In (section 5) |
| Colours drift from the brand | Strict white / `#2C7701` / black |
| Mixed fonts, serif fallback on the main CTA | One font system |
| "100% secure and safe", "Bank level security" | Verifiable wording, e.g. "AMFI-registered distributor. OTP-verified, encrypted transactions." |
| App mockup shows a sample client name and "10% P.A." | Neutral drawn mockup, no names or returns |
| Dense AMC text wall | Scrolling strip plus a tidy list page |
| Hero tinted blue-grey | Green-black overlay, lighter file, slow zoom |

## 5. Pages and navigation

**Nav:** `Home` · `Mutual Funds` · `Calculators` · `Insurance` · `Learn` · `More ▾` (Other Products, Downloads, About, How-to videos) · `Contact` · **[Sign In]** (green button) with a "Start investing" CTA in the hero.

**15 pages, each its own file:** Home, Mutual Funds, Other Products, Calculators, Insurance, Learn, Downloads, Contact, About, Fees and Commission, Disclaimer, How-to Videos, Privacy, Terms, 404.

### Home page sections

1. Hero (split layout): left, white background with the 3-step headline, one CTA and trust badges ("AMFI ARN 34180", "Registered since 2005"); right, the coins-and-green-arrow photo in a rounded frame with a drawn growth line over it and two floating chips
2. "Do you have a reason to invest?": 4 goal cards
3. Quick SIP calculator (live), beside the "Investment jar" photo
4. Why invest with us: 4 trust cards
5. App section: drawn phone mockup, 3 benefits, store badges
6. AMC strip (43 names, slow scroll)
7. Numbers and the 3 testimonials
8. Learn: 3 featured articles
9. Closing CTA band: call, WhatsApp, email, address
10. Footer: ARN, AMFI dates, disclaimers, links

## 6. Imagery plan (wealth, growth, charts)

**Generated by me (SVG/CSS, no licence issues):** hero artwork (rising green bars, a growth line that draws itself, a soft grid, a faint skyline), all section background patterns, CTA band art, and the **neutral phone mockup** (device frame, generic tiles for "Goals", "SIP", "Portfolio", a smooth sample line, no names and no figures).

**Photos received (10).** I checked each one. Files go in `src/assets/images/source/` under the names below.

| # | Received | Size | Verdict and use |
|---|---|---|---|
| 1 | Gold coin stacks with green plants and a green rising arrow, sunlit window, laptop | 1024x1536 (portrait) | **Best image: the new hero** (`hero-growth.jpg`). Bright, airy, and its greens match `#2C7701`. Portrait suits a split hero (image on the right in a rounded frame) better than a full-width banner. Subject is clear at about 560px wide, sharp even on retina. |
| 2 | Hand dropping coins into a jar labelled "Investment" | 832x1216 (portrait) | **SIP calculator section** (`sip-jar.jpg`), beside the calculator card ("small amounts, regularly"). It is warm orange and brown, so it gets a light colour grade toward neutral and green at build time so it doesn't fight the palette. |
| 3 | Current hero: blue-grey coin stacks and thumbs-up | 1920x660 | **Retired.** The blue tint is baked into the file, so it can't be recoloured cleanly. Replaced by #1. |
| 4 | Plain blue band with faint thumbs-up and laptop | 1920x613 | **Retired.** Used for testimonials on the current site; baked blue and nearly empty. Testimonials get a clean off-white band with a faint SVG pattern. |
| 5 | Two children with a globe (Kids Education) | 260x200 | **Goal card.** Low resolution, see note below. |
| 6 | Senior couple hiking (Retirement) | 260x200 | **Goal card.** Same note. |
| 7 | Wedding hands with green bangles (Kids Marriage) | 260x200 | **Goal card.** The green bangles fit the palette well. Same note. |
| 8 | Tax notebook and coffee, washed out (Tax Saving) | 326x200 | **Goal card.** Already faded, so it gets a darker overlay and will be kept subtle. Same note. |
| 9 | Dark blue skyline with a hand and charts | 1920x439 | **"Why invest with us" band.** Converted to greyscale, then a black-to-green overlay, so it reads as a dark, textured band in brand colours. |
| 10 | Hands on a calculator, fading into pale glass towers | 1920x554 | **Calculators page header strip** (`calculators-hero.jpg`). Already light and white-faded on the right, so text sits cleanly there. Used mostly as is. |

**Goal photos (#5-8) are tiny** (260 px wide, about 1x quality on a normal screen, but soft on retina and phones). I'll show them at their native size inside rounded cards, never stretched. If you can find larger originals (at least 600 px wide), drop them over the same filenames and the layout adapts. Otherwise they stay as is.

**Image licensing:** #1 and #2 look AI-generated, so there is nothing to credit. #3-10 come from your current site, so please confirm you have the right to reuse them. Photos kept are recorded in `CREDITS.md`.

**Generated by me (SVG/CSS):** growth line over the hero, section patterns, CTA band art, and the neutral phone mockup, as before.

**Build-time image handling:** every photo is converted to WebP in 2-3 sizes, lazy-loaded (the hero is not), with `width`/`height` set to avoid layout jumps. Colour grading for #2, #9 and #8 is done once by the build script, not with runtime filters.

## 7. Calculators (built in, all client-side)

Shared maths lives in one file (`finance.js`) so every calculator uses the same tested formulas. Default rates are editable by the user on the page and by you in `src/_data/calculators.json`. Every result shows: **"Illustrative only. Returns are not guaranteed. Mutual fund investments are subject to market risks."**

| Calculator | Inputs | Output |
|---|---|---|
| **SIP** | Monthly amount, expected return %, years | Invested amount, estimated value, gain, animated growth chart |
| **Lumpsum** | Amount, return %, years | Estimated value, chart |
| **Kids Education** | Present cost, years to goal, education inflation %, return % | Future cost and the monthly SIP needed |
| **Kids Marriage** | Present cost, years, inflation %, return % | Future cost and the monthly SIP needed |
| **Retirement** | Current age, retirement age, monthly expense, inflation %, return %, life expectancy | Corpus needed and the monthly SIP needed |
| **Tax Saving** | Investment amount, tax slab %, deduction limit (default editable) | Estimated tax saved, with a note that it applies only under the old tax regime |

Notes:
- Core formula: SIP future value `FV = P × [((1+i)^n − 1) / i] × (1+i)`, with monthly rate `i = r/12` and `n` months. Goal calculators first inflate the cost (`C × (1+inflation)^years`) and then solve for the SIP.
- Default return and inflation figures are conservative, clearly labelled as assumptions, and easy to change in the JSON. They are not predictions.
- **Tax rules change.** I'll keep the deduction limit and regime note in the data file, show the date of the rule, and ask you or your tax advisor to confirm before launch.
- Inputs use sliders plus number boxes, a stepper for years, Indian number formatting (₹ 12,50,000), and an animated result.
- Each of the 4 goal cards on the home page deep-links to its calculator (`calculators.html#education` and so on).

## 8. WhatsApp chat button

- Floating **56px circle**, bottom-right on every page, brand green `#2C7701` with a white WhatsApp glyph (not WhatsApp's own bright green, to keep the palette).
- Opens `https://wa.me/919026068150?text=…` with a prefilled message: "Hello ARJA Investments, I'd like to know more about investing in mutual funds."
- Soft pulse ring 3 times after a few seconds, then still. Tooltip "Chat with us on WhatsApp". Respects reduced-motion. Keeps clear of the footer on mobile and of the safe area on phones.
- The contact page and CTA band also have "Call", "WhatsApp" and "Email" buttons (`tel:`, `wa.me`, `mailto:`).

## 9. Code architecture (clean, one file per page)

### Decision

Plain HTML duplicates the header and footer in all 15 files, which is how sites drift out of sync. So I'll use **Eleventy (11ty) with Nunjucks templates**: each page is its own small file containing only its unique content, shared parts are written once, and the build outputs **plain static HTML** to `dist/`. No framework, no runtime JavaScript required to show content, and good for SEO. `dist/` can be opened directly from disk or uploaded to any host. (If you'd rather avoid Node altogether, the fallback is plain HTML with copy-pasted header and footer. I don't recommend it.)

### Programming languages (and why)

A website runs in the browser, which only understands three languages, so those are the core. Everything else is a deliberate choice.

| Layer | Choice | Why |
|---|---|---|
| Structure | **HTML5** (via Nunjucks templates) | Semantic, accessible, and ranked well by search engines |
| Styling | **Modern CSS** (custom properties, Grid, Flexbox, `clamp()`, `:has()`, container queries) | Enough for every layout and animation here; no Sass or Tailwind needed |
| Behaviour | **JavaScript (ES2022 modules), with JSDoc types and `// @ts-check`** | You get type checking in the editor with no compile step. TypeScript would add a build step for little gain on a site this size. If you prefer full TypeScript for `calculators/` only, `esbuild` is already in the toolchain and it costs almost nothing to switch. |
| Content | **JSON** | AMCs, testimonials, nav, calculator defaults: editable without touching code |
| Build | **Node.js** (Eleventy, esbuild, sharp) | Used only at build time; the visitor never runs it |

**Not chosen, on purpose:**
- **Python, PHP, Java:** all need a server. The site is static, so hosting is free and faster, and there is nothing to hack.
- **React / Next.js / Vue:** a framework would ship 100+ KB of JavaScript to show mostly fixed content and would hurt speed and SEO on cheap phones. Not worth it for 15 mostly static pages.
- **Astro** is a good alternative (same idea as Eleventy, a little heavier). I picked Eleventy because it stays closest to plain HTML.

### Folder structure

```
ARJA Website/
├─ .agents/, .claude/, skills-lock.json      (existing skills, untouched)
├─ src/
│  ├─ pages/                                 ← ONE FILE PER PAGE
│  │  ├─ index.njk
│  │  ├─ mutual-funds.njk
│  │  ├─ other-products.njk
│  │  ├─ calculators.njk
│  │  ├─ insurance.njk
│  │  ├─ learn.njk
│  │  ├─ downloads.njk
│  │  ├─ contact.njk
│  │  ├─ about.njk
│  │  ├─ fees-and-commission.njk
│  │  ├─ disclaimer.njk
│  │  ├─ how-to-videos.njk
│  │  ├─ privacy.njk
│  │  ├─ terms.njk
│  │  └─ 404.njk
│  ├─ _includes/
│  │  ├─ layouts/    base.njk, inner-page.njk
│  │  ├─ partials/   head.njk, header.njk, footer.njk, whatsapp-button.njk, cta-band.njk, disclaimer-line.njk
│  │  └─ components/ button.njk, goal-card.njk, trust-card.njk, testimonial.njk, section-heading.njk, phone-mockup.njk
│  ├─ _data/                                 ← all editable content, no HTML knowledge needed
│  │  ├─ site.json          (name, ARN, dates, address, phones, email, signInUrl, store links)
│  │  ├─ nav.json, amcs.json, testimonials.json, goals.json, faqs.json, articles.json
│  │  └─ calculators.json   (default rates, inflation, tax limit)
│  └─ assets/
│     ├─ css/
│     │  ├─ 00-tokens.css  01-reset.css  02-base.css  03-layout.css
│     │  ├─ components/  buttons, header, footer, cards, forms, whatsapp, calculator, carousel, marquee
│     │  └─ pages/       home, calculators, contact, learn
│     ├─ js/
│     │  ├─ main.js       (loads only what the page needs)
│     │  ├─ modules/      header, reveal, counters, carousel, marquee, form
│     │  └─ calculators/  finance.js, sip.js, lumpsum.js, goal.js, retirement.js, tax.js, chart.js, ui.js
│     ├─ images/   source/ (your originals), generated (WebP output), patterns/, og/
│     ├─ fonts/
│     └─ logo/     arja-logo.svg, arja-logo-white.svg, favicon.svg
├─ eleventy.config.js
├─ package.json                              (scripts: dev, build, check)
├─ dist/                                     (generated; this is what you deploy)
├─ PLAN.md   README.md   CREDITS.md
```

### Rules for the code

- **One page = one file**; its front matter sets title, description, permalink (`mutual-funds.html`, so links work even from disk), and which page CSS/JS to load.
- **Content lives in `_data/*.json`.** To add an AMC, change a phone number or edit a testimonial, you edit one JSON line and rebuild.
- **CSS:** design tokens first, then base, then components, then page files. Class names follow one convention (BEM-style, `.card__title`). No inline styles. Bundled and minified at build.
- **JS:** small ES modules, one job each, no jQuery, no big libraries. Calculator maths is separate from the UI so it can be tested.
- **Build:** `npm run dev` (live preview), `npm run build` (writes `dist/`), `npm run check` (links, HTML validity, Lighthouse and accessibility). Image conversion to WebP and bundling are part of the build.
- `README.md` explains in plain steps how to edit content, swap a photo, update the logo and deploy.

## 10. Motion spec

Purposeful, quick, calm. One ease-out curve, 150-250 ms for UI, 500-700 ms for reveals.

- **Buttons:** hover lifts 2px with a soft green glow and an arrow that slides right; press scales to 0.97; the main CTA has a gentle shine that stops after a few cycles; visible focus ring.
- **Load:** staggered fade-up of headline, sub-text, CTA and badges; hero background slow zoom; growth line draws itself.
- **Scroll:** sections fade and rise, cards stagger (IntersectionObserver); counters count up.
- **Header:** transparent on the hero, white with a shadow after scroll; mobile menu slides in.
- **Cards:** lift and image zoom on hover. **Testimonials:** fade carousel, pauses on hover. **AMC strip:** slow marquee, pauses on hover.
- **Calculators:** values and the chart animate as sliders move.
- Respects `prefers-reduced-motion`. Only `transform` and `opacity` animate, for 60fps on low-end phones.

## 11. Skills and tooling

**Skills already installed in your folder** (20, from `emilkowalski/skills`) that I'll use: `animate`, `choreograph`, `animation-performance`, `animation-vocabulary`, `emil-design-eng`, `apple-design`, `find-animation-opportunities`, `review-animations`, `improve-animations`. Also `frontend-design` for type and layout.
Not relevant here (ignored): `write-swift`, `animate-expo`, `mobile-native`, `ask-sonner`, `gestures`, `pick-ui-library`.

I searched the skill catalog for web-design, SEO, accessibility and responsive-CSS skills and found nothing extra to add, so the set above covers it.

**Tooling I'll install in the build phase (npm, into this project only):** `@11ty/eleventy` (templates), `esbuild` (JS bundle), `lightningcss` (CSS bundle), `sharp` (WebP image conversion), `svgo` (SVG clean-up), `html-validate`, `pa11y` and `lighthouse` (accessibility and performance checks).

## 12. Placeholder copy (to be replaced with yours)

All placeholders carry a visible `[PLACEHOLDER]` tag in the source so none slips through to launch.

- **SIP section ("Investing in SIP is simple and quick"):** "A Systematic Investment Plan (SIP) invests a fixed amount in a mutual fund scheme at regular intervals. Start small, stay regular, and let time work for you. 1. Choose a scheme. 2. Set your amount and date. 3. Approve once and invest automatically." [PLACEHOLDER]
- **About:** "ARJA Investments Services Pvt. Ltd. is an AMFI-registered mutual fund distributor (ARN 34180) based in Kanpur, registered since 16 December 2005. [PLACEHOLDER: our story, team, values, number of families served]"
- **Fees and Commission:** "[PLACEHOLDER: replace with your actual commission disclosure.] As an AMFI-registered distributor we may receive commission from mutual fund houses on regular-plan investments. Investors can also invest directly with a fund house at no distributor commission. Details of the commission we receive are available on request." (Needs your confirmation before launch.)
- **Disclaimer:** your existing footer text kept as is ("We are a AMFI (Association of Mutual Fund in India) registered MF Distributor vide ARN : 34180...") plus the standard line "Mutual fund investments are subject to market risks. Read all scheme-related documents carefully."
- **How-to Videos:** a grid of video slots ("How to register", "How to start a SIP", "How to redeem"), each with a [PLACEHOLDER] for your YouTube link.
- **Insurance / Other Products / Learn:** short, plain-language placeholder descriptions and 6 starter articles ("What is a SIP?", "What is a mutual fund?", "ELSS explained", "How much to save for retirement", "Debt vs equity funds", "KYC in 3 steps"), written in simple English and marked for your review.

## 13. Compliance and wording

- Keep ARN 34180, registration date and validity in the header strip and footer.
- Show "Mutual fund investments are subject to market risks. Read all scheme-related documents carefully." in the footer and on every calculator result.
- No guaranteed-return language anywhere. The drawn app mockup carries no return figures.
- Testimonials appear as received, with a line that individual experiences are not a guarantee of results.
- Calculators and the tax note are labelled illustrative; the tax limit is dated and flagged for your confirmation.
- Privacy Policy and Terms pages included. Contact form collects only name, phone, email and message, with a consent checkbox.

## 14. Quality bar

- Responsive at 360 / 768 / 1024 / 1440 px, mobile-first.
- Lighthouse Performance, Accessibility and SEO all 90+. WCAG AA contrast, keyboard navigation, alt text, form labels.
- Hero under about 200 KB, page weight under about 1 MB.
- SEO: unique titles and descriptions, Open Graph, `sitemap.xml`, `robots.txt`, `FinancialService` / `LocalBusiness` structured data for Kanpur.

## 15. Build phases

1. **Setup:** copy your logo into `assets/logo`, create the white and favicon versions, install tooling, create the folder structure, tokens, base CSS, layouts, header, footer, WhatsApp button.
2. **Home page:** all 10 sections with animations.
3. **Calculators:** shared maths, 6 calculators, charts, deep links.
4. **Inner pages:** the other 14 pages, each its own file, with placeholder copy.
5. **Polish and checks:** motion audit, responsive, accessibility, performance, link check.
6. **Handoff:** `README.md`, `CREDITS.md`, deployment steps (Netlify or Cloudflare Pages).

## 16. Still needed from you (none block the start)

1. **Sign In / "Get started now" URL**, and the **Play Store and App Store links**. I'll put clearly marked placeholders in `site.json` until then.
2. **Photos:** all 10 received. Optional only: larger versions (600 px wide or more) of the 4 goal photos, and confirmation that you may reuse #3-10.
3. **A quick check, before launch,** of the Fees and Commission wording and the tax-saving rule in the calculator.
4. Optional: logo usage rules from your designer, if you have any (clear space, minimum size).

## 17. Assumptions unless you say otherwise

- English only. Static site, no backend; the contact form uses Netlify Forms or Formspree.
- No investment is executed on this site. Sign In and "Get started" hand off to your existing transaction platform.
- AMCs are shown as text names, not logos (their logos are trademarks).
- The "years registered" figure is calculated from 16-12-2005.
