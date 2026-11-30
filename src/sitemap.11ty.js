// Writes sitemap.xml when the live address is known: from the hosting build (SITE_URL,
// set automatically on GitHub Pages) or from "url" in src/_data/site.json.
const liveUrl = (data) => data.deploy?.siteUrl || data.site.url;

export default class Sitemap {
  data() {
    return {
      permalink: (data) => (liveUrl(data) ? "sitemap.xml" : false),
      eleventyExcludeFromCollections: true,
    };
  }

  render(data) {
    const base = liveUrl(data);
    const pages = data.collections.all
      .filter((p) => (p.url && p.url.endsWith(".html")) || p.url === "/")
      .filter((p) => !p.url.includes("404"));
    const urls = pages.map((p) => `  <url><loc>${base}${p.url === "/" ? "/" : p.url}</loc></url>`).join("\n");
    return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
  }
}
