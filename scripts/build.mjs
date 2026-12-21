/**
 * Production build: copy ONLY the public allowlist into dist/.
 *
 * The repository also contains legacy Jekyll/Next remnants, docs, the
 * agent knowledge base (portfolio.txt) and server code. Serving the repo
 * root (the previous setup) exposed all of that publicly. The allowlist
 * below is the complete live surface; anything not listed is not deployed.
 * Serverless functions in /api are detected by Vercel from the repo root
 * and are not part of the static output.
 */
import { cpSync, existsSync, mkdirSync, rmSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');

const FILES = [
  'index.html',
  'gallery.html',
  'admin.html',
  '404.html',
  'favicon.svg',
  'talha-cv.pdf',
  'resume.pdf',
  'robots.txt',
  'sitemap.xml',
  'data/gallery-data.json',
];
const DIRS = ['img'];

rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });

let copied = 0;
const missing = [];
for (const file of FILES) {
  const src = join(root, file);
  if (!existsSync(src)) { missing.push(file); continue; }
  mkdirSync(dirname(join(dist, file)), { recursive: true });
  cpSync(src, join(dist, file));
  copied++;
}
for (const dir of DIRS) {
  const src = join(root, dir);
  if (!existsSync(src) || !statSync(src).isDirectory()) { missing.push(dir + '/'); continue; }
  cpSync(src, join(dist, dir), { recursive: true });
  copied++;
}

if (missing.length > 0) {
  console.warn('Build warning: missing allowlisted paths (sparse checkout?): ' + missing.join(', '));
}
console.log(`Static build ready: ${copied} allowlisted entries copied to dist/`);
