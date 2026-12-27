// Writes the finished HTML into dist/index.html, so the page reads complete before any script runs.
import { readFile, rm, writeFile } from 'node:fs/promises';

const { render, head } = await import(new URL('../.ssr/entry-server.js', import.meta.url));
const file = new URL('../dist/index.html', import.meta.url);
let html = (await readFile(file, 'utf8')).replace('<!--app-->', () => render()).replace('<!--head-->', () => head());
// LinkedIn and WhatsApp only show the preview picture when it has a full address: SITE_URL=https://… npm run build
const site = process.env.SITE_URL?.replace(/\/$/, '');
if (site) {
  html = html
    .replace('content="./og.jpg"', `content="${site}/og.jpg"`)
    .replace('</title>', `</title>\n    <link rel="canonical" href="${site}/" />\n    <meta property="og:url" content="${site}/" />`);
}
await writeFile(file, html);
await rm(new URL('../.ssr', import.meta.url), { recursive: true, force: true });
console.log(`prerendered dist/index.html (${(html.length / 1024).toFixed(1)} KB)`);
