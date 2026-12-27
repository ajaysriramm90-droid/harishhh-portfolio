// Writes the finished HTML into dist/index.html, so the page reads complete before any script runs.
import { readFile, rm, writeFile } from 'node:fs/promises';

const { render, head } = await import(new URL('../.ssr/entry-server.js', import.meta.url));
const file = new URL('../dist/index.html', import.meta.url);
const html = (await readFile(file, 'utf8')).replace('<!--app-->', () => render()).replace('<!--head-->', () => head());
await writeFile(file, html);
await rm(new URL('../.ssr', import.meta.url), { recursive: true, force: true });
console.log(`prerendered dist/index.html (${(html.length / 1024).toFixed(1)} KB)`);
