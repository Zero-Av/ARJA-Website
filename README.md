# ARJA Investments Services Pvt. Ltd.: website

A fast, static website for an AMFI-registered mutual fund distributor (ARN 34180). Fifteen pages, six built-in calculators, a WhatsApp button on every page. The build turns small template files into plain HTML in `dist/`, which you can upload to any host or open straight from your computer.

## What you need

- [Node.js](https://nodejs.org) 20 or newer (only for building; visitors never run it).

## Everyday commands

Run these in the project folder.

```powershell
npm install
```
Installs the build tools. Do this once.

```powershell
npm run dev
```
Builds the site and opens a live preview at http://localhost:8080. Pages reload as you save.

```powershell
npm run build
```
Writes the finished site to `dist/`. This is the folder you upload.

```powershell
npm run check
```
Builds, runs the calculator maths tests, and validates every page's HTML.

```powershell
npm run audit
```
Runs Lighthouse (mobile) on every built page using your installed Chrome, prints the scores and anything below 90, and saves full reports to `reports/lighthouse/`. Run `npm run build` first.

Each build also prints a list of pages that still contain `[PLACEHOLDER]` text, so nothing slips through to launch.

## Where things live

```
src/
  pages/          one file per page (index.njk = home, calculators.njk, contact.njk ...)
  _data/          all editable content, as JSON (see below)
  _includes/
    layouts/      base page and inner-page templates
    partials/     header, footer, WhatsApp button, closing call-to-action
    components/   icons, cards, image helper, calculator fields, phone illustration
  assets/
    css/          00-tokens (colours, type, spacing), base, layout, components/, pages/
    js/           main.js (every page), home.js, contact.js, calculators/ (maths, chart, UI)
    images/source your original photos (edit these)
    logo/         arja-logo.svg, arja-logo-white.svg, favicon.svg
scripts/          image conversion and font copying
tests/            calculator maths tests
dist/             the built site (generated, don't edit)
```

## Editing content (no HTML needed)

All of these are in `src/_data/`. Change the value, save, and rebuild.

| To change | Edit |
|---|---|
| Phone numbers, email, address, ARN dates, WhatsApp number and message | `site.json` |
| Sign in, Get started, Play Store and App Store links | `site.json` (`signInUrl`, `getStartedUrl`, `playStoreUrl`, `appStoreUrl`) |
| The live web address (turns on canonical links and `sitemap.xml`) | `site.json` → `url` |
| Fund houses (the strip on the home page and the full list) | `amcs.json` |
| Testimonials | `testimonials.json` |
| Goal cards on the home page | `goals.json` |
| Learn articles | `articles.json` |
| FAQs on the Mutual Funds page | `faqs.json` |
| Calculator defaults, slider ranges, tax limit and cess | `calculators.json` |
| Menu and footer links | `nav.json` |

Text that only appears on one page is in that page's file in `src/pages/`.

## Swapping a photo

1. Put the new photo in `src/assets/images/source/` using **the same file name** (for example `hero-growth.png`). JPG, PNG or WebP all work.
2. Run `npm run build`. The build converts it to WebP in two or three sizes and applies the same colour treatment as before.

Goal photos are shown no larger than their original size. If you find larger versions (600 px wide or more), drop them in and they'll look sharper on phones.

## Updating the logo

Every logo file on the site is made from **one file** in `src/assets/logo/source/`:

- `logo.svg` (best: stays sharp at any size), or
- `logo.png` (must have a transparent background; the bigger the better).

**To change the logo:** delete the old file in `source/`, drop in the new one named `logo.svg` or `logo.png`, and run `npm run build`. If both exist, the SVG wins. Older logos are kept in `source/previous/` for reference and are never used.

The build (`scripts/build-logo.js`) then makes everything, sized to the new logo's proportions automatically:

| File | Where it's used |
|---|---|
| `arja-logo.svg` (or `.png`) | Header and mobile menu (48 px tall, 40 px on phones) |
| `arja-logo-white.svg` (or `.png`) | Black footer: the mark keeps its colours, the words turn white |
| `favicon.png` | Browser tab: the mark on a rounded square in the logo's colour |
| `apple-touch-icon.png` | Phone home-screen icon |
| `images/og/og-default.png` | Preview when the site is shared on WhatsApp or social media |

It works best when the mark (symbol) is on the left with a small gap before the words, like the current logo. If the logo has a solid background, the build stops and tells you to export it with a transparent one. If it can't find a gap, it makes the whole footer logo white and says so.

## The contact form

The form works on [Netlify](https://www.netlify.com) with no setup: Netlify detects it and emails you each message (turn on notifications in the Netlify dashboard under Forms).

On any other host, create a free form at [Formspree](https://formspree.io), copy its endpoint (it looks like `https://formspree.io/f/abcdwxyz`) into `site.json` → `formAction`, and rebuild.

## Deploying

**cPanel hosting (main):** `.github/workflows/deploy-cpanel.yml` builds the site on every push to `main`, runs the tests, and uploads only the changed files to the hosting over encrypted FTP (FTPS). Pages removed from the site are removed from the server too. Files the workflow didn't put there (an old site's files, cPanel's own `.well-known` and `cgi-bin` folders) are left alone. `src/.htaccess` (copied into `dist/` by the build) sets the "page not found" page, compression and browser caching.

One-time setup:

1. In cPanel open **FTP Accounts** and create an account (e.g. `deploy@yourdomain.in`) whose **Directory** is the website folder, `public_html`. That account can reach only the website, not email or settings. Note the server name under **Configure FTP Client** (usually `ftp.yourdomain.in`).
2. If an old website is in `public_html`, back it up first (File Manager > select all > Compress, then download the zip). The first upload replaces the old home page; old files with other names stay until you delete them.
3. On GitHub open the repo's **Settings > Secrets and variables > Actions**. Under **Secrets** add `FTP_SERVER`, `FTP_USERNAME` and `FTP_PASSWORD`. Under **Variables** add `SITE_URL`, the live address with no trailing slash (e.g. `https://www.yourdomain.in`). If you use the main cPanel login instead of the account from step 1, also add the variable `FTP_DIR` = `public_html/`.
4. Open **Actions > Deploy to cPanel hosting > Run workflow**. A green tick means the site is live on your domain.
5. Once cPanel > **SSL/TLS Status** shows the domain in green, turn on the https redirect in `src/.htaccess` (remove the `#` from the three `Rewrite` lines) and push.
6. Turn off the GitHub Pages copy so search engines see one site: **Actions > Deploy to GitHub Pages > ··· > Disable workflow**.

Until `FTP_SERVER` is set, the workflow still builds and tests the site but skips the upload.

**GitHub Pages (set up):** the workflow in `.github/workflows/deploy-pages.yml` builds and publishes the site every time you push to `main`. The site appears at `https://<your-username>.github.io/<repo-name>/`.

1. One time only: on GitHub open the repo's **Settings > Pages**, and under "Build and deployment" set **Source** to **GitHub Actions**.
2. Push to `main`. Watch progress in the repo's **Actions** tab; a green tick means the site is live (usually within 2 minutes).
3. To re-publish without a change, open **Actions > Deploy to GitHub Pages > Run workflow**.

The build adjusts every link for the `/<repo-name>/` folder automatically. GitHub Pages can't receive form submissions, so for the contact form create a free form at [Formspree](https://formspree.io) and paste its address into `site.json` → `formAction`. To use your own domain (e.g. `www.arjainvestments.in`), add it under **Settings > Pages > Custom domain** and follow GitHub's DNS steps.

**Netlify:** create a new site from this folder (or from a Git repository), set the build command to `npm run build` and the publish directory to `dist`.

**Cloudflare Pages:** same settings: build command `npm run build`, output directory `dist`.

**Any other host:** run `npm run build` and upload the contents of `dist/`.

## Before launch

- Replace every `[PLACEHOLDER]` (the build lists them; they show with a yellow highlight on the page).
- Paste the three testimonials word for word into `testimonials.json`.
- Add the real Sign in, Get started and app store links in `site.json`.
- Set `site.json` → `url` to the live address, then uncomment the `Sitemap:` line in `src/robots.txt`.
- Have the Fees and Commission wording and the tax-saving rule (limit, cess, old-regime note in `calculators.json`) checked.
- Replace the stand-in logo with your real one.
