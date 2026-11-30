// Writes sitemap.xml once the live domain is set in src/_data/site.json ("url").
export default class Sitemap {
  data() {
    return {
      permalink: (data) => (data.site.url ? "sitemap.xml" : false),
      eleventyExcludeFromCollections: true,
    };
  }

  render({ site, collections }) {
    const pages = collections.all
      .filter((p) => p.url && p.url.endsWith(".html") || p.url === "/")
      .filter((p) => !p.url.includes("404"));
    const urls = pages
      .map((p) => `  <url><loc>${site.url}${p.url === "/" ? "/" : p.url}</loc></url>`)
      .join("\n");
    return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
  }
}
