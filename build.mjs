// Builds dist/: expands partials, inlines minified CSS, and fingerprints script.js for long-term caching.
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import CleanCSS from 'clean-css';
import { minify } from 'terser';

const out = 'dist';
const pages = ['index.html', 'services.html', 'privacy.html', '404.html'];
rmSync(out, { recursive: true, force: true });
mkdirSync(out);

for (const entry of ['.well-known', 'icons', 'images', 'vendor', 'robots.txt', 'sitemap.xml', 'stylesheet.xsl', 'ads.txt', 'ethnic-makeup-seo-image.jpg']) {
  cpSync(entry, `${out}/${entry}`, { recursive: true });
}
// Root copies so crawlers/browsers that request /favicon.ico and /manifest.json do not 404.
cpSync('icons/favicon.ico', `${out}/favicon.ico`);
cpSync('icons/manifest.json', `${out}/manifest.json`);

const css = new CleanCSS({ level: 2 }).minify(readFileSync('styles.css', 'utf8'));
if (css.errors.length) throw new Error(css.errors.join('\n'));

const js = (await minify(readFileSync('script.js', 'utf8'), { compress: true, mangle: true })).code;
const jsName = `script.${createHash('sha256').update(js).digest('hex').slice(0, 10)}.js`;
writeFileSync(`${out}/${jsName}`, js);

const sw = (await minify(readFileSync('service-worker.js', 'utf8'))).code;
writeFileSync(`${out}/service-worker.js`, sw);

const partials = Object.fromEntries(
  ['head', 'header', 'footer'].map(name => [name, readFileSync(`partials/${name}.html`, 'utf8').trim()]),
);

for (const page of pages) {
  let html = readFileSync(page, 'utf8').replace(/<!-- @include (\w+) -->/g, (_, name) => {
    if (!partials[name]) throw new Error(`${page}: unknown partial ${name}`);
    return partials[name];
  });
  html = html
    .replace('<link rel="stylesheet" href="/styles.css" />', () => `<style>${css.styles}</style>`)
    .replace(/src="\/?script\.js"/, `src="/${jsName}"`)
    // Keep Cloudflare from rewriting mailto → /cdn-cgi/l/email-protection (Ahrefs 404s).
    .replace(
      /<a\b([^>]*\bhref="mailto:[^"]*"[^>]*)>([\s\S]*?)<\/a>/gi,
      '<!--email_off--><a$1>$2</a><!--email_on-->',
    );
  if (!html.includes('<style>') || !html.includes(jsName)) throw new Error(`${page}: asset placeholders not found`);
  writeFileSync(`${out}/${page}`, html);
}

console.log(`built ${out}/ (${pages.length} pages, css ${css.styles.length}B inline, ${jsName} ${js.length}B)`);
