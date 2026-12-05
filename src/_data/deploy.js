// Where the site is published. Set by the hosting build, so nothing here needs editing:
//   BASE_PATH  the folder the site lives in, e.g. "/ARJA-Website/" on GitHub Pages ("/" everywhere else)
//   SITE_URL   the full address, e.g. "https://zero-av.github.io/ARJA-Website" (used for canonical
//              links, the share image and sitemap.xml). Falls back to "url" in site.json.
//   assetVersion  added to the CSS and JS links (?v=...), so every publish gets fresh styles and
//                 scripts instead of a copy the browser saved earlier. The commit on GitHub Actions,
//                 the build time everywhere else.
export default function () {
  const raw = process.env.BASE_PATH || "/";
  const basePath = `/${raw.replace(/^\/+|\/+$/g, "")}/`.replace(/^\/\/$/, "/");
  const siteUrl = (process.env.SITE_URL || "").replace(/\/+$/, "");
  const assetVersion = (process.env.GITHUB_SHA || "").slice(0, 7) || Date.now().toString(36);
  return { basePath, siteUrl, assetVersion };
}
