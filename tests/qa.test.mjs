/**
 * QA regression suite — node:test, no dependencies. Run: npm test
 * Covers API handlers (mocked ImageKit), signature generation, gallery
 * data schema/consistency, link/anchor/asset integrity, icon-label
 * matching, and no-hardcoded-secrets checks.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const core = require('../lib/gallery-core.js');

const read = (p) => readFileSync(join(root, p), 'utf8');
const indexHtml = read('index.html');
const galleryHtml = read('gallery.html');
const adminHtml = read('admin.html');
const seed = JSON.parse(read('data/gallery-data.json'));

/* ---------- helpers ---------- */
function mockRes() {
  return {
    statusCode: null, body: null, headers: {},
    setHeader(k, v) { this.headers[k] = v; },
    writeHead(status, headers) { this.statusCode = status; Object.assign(this.headers, headers || {}); },
    end(body) { this.body = body ? JSON.parse(body) : null; },
  };
}
function mockReq({ method = 'GET', headers = {}, body } = {}) {
  return { method, headers, body, socket: { remoteAddress: '127.0.0.1' } };
}
function withEnv(env, fn) {
  const saved = { ...process.env };
  for (const k of ['IMAGEKIT_PUBLIC_KEY', 'IMAGEKIT_PRIVATE_KEY', 'IMAGEKIT_URL_ENDPOINT', 'ADMIN_PASSWORD']) delete process.env[k];
  Object.assign(process.env, env);
  return Promise.resolve().then(fn).finally(() => {
    for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k];
    Object.assign(process.env, saved);
  });
}
const CONFIGURED = {
  IMAGEKIT_PUBLIC_KEY: 'public_test',
  IMAGEKIT_PRIVATE_KEY: 'private_test',
  IMAGEKIT_URL_ENDPOINT: 'https://ik.imagekit.io/testid',
  ADMIN_PASSWORD: 'correct-horse-battery-staple',
};

/* ---------- signature / auth primitives ---------- */
test('ImageKit signature is HMAC-SHA1(token+expire) hex', () => {
  const crypto = require('crypto');
  const expected = crypto.createHmac('sha1', 'private_test').update('tok123' + 1893456000).digest('hex');
  assert.equal(core.signUpload('private_test', 'tok123', 1893456000), expected);
  assert.match(core.signUpload('k', 't', 1), /^[0-9a-f]{40}$/);
});

test('upload auth params: expire < 1h, unique tokens', () => {
  const cfg = core.envConfig(CONFIGURED);
  const a = core.makeUploadAuth(cfg, 1000000);
  const b = core.makeUploadAuth(cfg, 1000000);
  assert.ok(a.expire - 1000000 < 3600 && a.expire > 1000000);
  assert.notEqual(a.token, b.token);
  assert.equal(a.folder, '/portfolio-gallery/uploads');
});

test('safeEqual: correct/incorrect/empty', () => {
  assert.equal(core.safeEqual('abc', 'abc'), true);
  assert.equal(core.safeEqual('abc', 'abd'), false);
  assert.equal(core.safeEqual('', ''), false);
  assert.equal(core.safeEqual('', 'abc'), false);
});

/* ---------- gallery validation ---------- */
test('validateGalleryData accepts seed data', () => {
  const checked = core.validateGalleryData(seed);
  assert.equal(checked.ok, true, checked.error);
  assert.equal(checked.events.length, seed.length);
});

test('validateGalleryData rejects base64 images, dup ids, javascript URLs', () => {
  const base = { id: 'x', title: 'X', category: 'event', images: [] };
  assert.equal(core.validateGalleryData([{ ...base, images: ['data:image/png;base64,AAAA'] }]).ok, false);
  assert.equal(core.validateGalleryData([base, base]).ok, false);
  assert.equal(core.validateGalleryData([{ ...base, images: ['javascript:alert(1)'] }]).ok, false);
  assert.equal(core.validateGalleryData([{ ...base, title: '' }]).ok, false);
  assert.equal(core.validateGalleryData('nope').ok, false);
  assert.equal(core.validateGalleryData(null).ok, false);
});

test('validateGalleryData strips unsafe action URLs, keeps safe ones', () => {
  const checked = core.validateGalleryData([{
    id: 'x', title: 'X', category: 'event', images: ['https://ik.imagekit.io/id/a.jpg'],
    actions: [
      { label: 'bad', url: 'javascript:alert(1)' },
      { label: 'ok', url: 'index.html#community', primary: true },
      { label: 'mail', url: 'mailto:a@b.com' },
    ],
  }]);
  assert.equal(checked.ok, true);
  assert.deepEqual(checked.events[0].actions.map(a => a.label), ['ok', 'mail']);
});

/* ---------- API handlers ---------- */
const galleryHandler = require('../api/gallery.js');
const authHandler = require('../api/imagekit-auth.js');
const verifyHandler = require('../api/admin-verify.js');

test('GET /api/gallery unconfigured -> seed fallback, configured:false', async () => {
  await withEnv({}, async () => {
    const res = mockRes();
    await galleryHandler(mockReq(), res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.source, 'seed');
    assert.equal(res.body.configured, false);
    assert.ok(res.body.events.length >= 10);
  });
});

test('POST /api/gallery without ADMIN_PASSWORD -> 503, no fake success', async () => {
  await withEnv({}, async () => {
    const res = mockRes();
    await galleryHandler(mockReq({ method: 'POST', headers: { 'x-admin-password': 'x' }, body: seed }), res);
    assert.equal(res.statusCode, 503);
    assert.match(res.body.error, /ADMIN_PASSWORD/);
  });
});

test('POST /api/gallery wrong password -> 401', async () => {
  await withEnv(CONFIGURED, async () => {
    const res = mockRes();
    await galleryHandler(mockReq({ method: 'POST', headers: { 'x-admin-password': 'wrong' }, body: seed }), res);
    assert.equal(res.statusCode, 401);
  });
});

test('POST /api/gallery correct password but ImageKit unconfigured -> 503 explicit', async () => {
  await withEnv({ ADMIN_PASSWORD: CONFIGURED.ADMIN_PASSWORD }, async () => {
    const res = mockRes();
    await galleryHandler(mockReq({ method: 'POST', headers: { 'x-admin-password': CONFIGURED.ADMIN_PASSWORD }, body: seed }), res);
    assert.equal(res.statusCode, 503);
    assert.match(res.body.error, /IMAGEKIT_/);
  });
});

test('POST /api/gallery invalid payload -> 400', async () => {
  await withEnv(CONFIGURED, async () => {
    const res = mockRes();
    await galleryHandler(mockReq({ method: 'POST', headers: { 'x-admin-password': CONFIGURED.ADMIN_PASSWORD }, body: [{ id: 'x' }] }), res);
    assert.equal(res.statusCode, 400);
  });
});

test('PUT /api/gallery -> 405', async () => {
  await withEnv(CONFIGURED, async () => {
    const res = mockRes();
    await galleryHandler(mockReq({ method: 'PUT' }), res);
    assert.equal(res.statusCode, 405);
  });
});

test('POST /api/imagekit-auth: auth + signature shape', async () => {
  await withEnv(CONFIGURED, async () => {
    let res = mockRes();
    await authHandler(mockReq({ method: 'POST', headers: {} }), res);
    assert.equal(res.statusCode, 401);

    res = mockRes();
    await authHandler(mockReq({ method: 'POST', headers: { 'x-admin-password': CONFIGURED.ADMIN_PASSWORD } }), res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.publicKey, 'public_test');
    assert.match(res.body.signature, /^[0-9a-f]{40}$/);
    assert.ok(res.body.expire > Math.floor(Date.now() / 1000));
    assert.ok(!JSON.stringify(res.body).includes('private_test'), 'private key must never be returned');
  });
});

test('POST /api/admin-verify reports configured state', async () => {
  await withEnv({ ADMIN_PASSWORD: 'pw' }, async () => {
    const res = mockRes();
    await verifyHandler(mockReq({ method: 'POST', headers: { 'x-admin-password': 'pw' } }), res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.configured, false);
    assert.ok(res.body.missing.includes('IMAGEKIT_PRIVATE_KEY'));
  });
});

/* ---------- mocked ImageKit persistence ---------- */
test('saveGallery uploads gallery.json with basic auth + overwrite flags', async () => {
  const cfg = core.envConfig(CONFIGURED);
  let seen = null;
  const fetchImpl = async (url, opts) => {
    seen = { url, opts };
    return { ok: true, json: async () => ({ url: 'https://ik.imagekit.io/testid/portfolio-gallery/gallery.json', fileId: 'f1' }) };
  };
  const saved = await core.saveGallery(cfg, seed, { fetchImpl });
  assert.equal(seen.url, 'https://upload.imagekit.io/api/v1/files/upload');
  assert.equal(seen.opts.headers.Authorization, 'Basic ' + Buffer.from('private_test:').toString('base64'));
  assert.equal(seen.opts.body.get('fileName'), 'gallery.json');
  assert.equal(seen.opts.body.get('folder'), '/portfolio-gallery');
  assert.equal(seen.opts.body.get('useUniqueFileName'), 'false');
  assert.equal(seen.opts.body.get('overwriteFile'), 'true');
  assert.ok(saved.url.endsWith('gallery.json'));
});

test('saveGallery surfaces ImageKit error message', async () => {
  const cfg = core.envConfig(CONFIGURED);
  const fetchImpl = async () => ({ ok: false, status: 401, json: async () => ({ message: 'Invalid private key' }) });
  await assert.rejects(() => core.saveGallery(cfg, seed, { fetchImpl }), /Invalid private key/);
});

test('fetchGallery reads ImageKit JSON with cache-busting, falls back on 404', async () => {
  const cfg = core.envConfig(CONFIGURED);
  let seenUrl = null;
  const okFetch = async (url) => { seenUrl = url; return { ok: true, json: async () => seed }; };
  const fromIk = await core.fetchGallery(cfg, { fetchImpl: okFetch });
  assert.equal(fromIk.source, 'imagekit');
  assert.match(seenUrl, /ik\.imagekit\.io\/testid\/portfolio-gallery\/gallery\.json\?v=\d+/);

  const notFound = async () => ({ ok: false, status: 404, json: async () => ({}) });
  const fromSeed = await core.fetchGallery(cfg, { fetchImpl: notFound });
  assert.equal(fromSeed.source, 'seed');
  assert.ok(fromSeed.events.length >= 10);
});

/* ---------- content consistency ---------- */
test('no known typos / stale dates / contradictory figures in live pages', () => {
  const banned = ['Deveoper', 'produt', 'concpet', 'realated', 'an member', '500+ participants', '500+ samples',
    '500+ annotated', '500+ clinical', '500+ Attendees', '500+ Participants',
    '350+ participants', '350+ Attendees', 'Jun–Aug 2025', 'Jun 2025 – Aug 2025',
    'Jul 2026 – Present', 'Sep–Nov 2024', 'Sep 2024 – Nov 2024', 'Jul 2027',
    'talha-rehman-aiengineer', 'specifc'];
  for (const [name, html] of [['index', indexHtml], ['gallery', galleryHtml], ['admin', adminHtml]]) {
    for (const phrase of banned) {
      assert.ok(!html.includes(phrase), `${name}.html still contains "${phrase}"`);
    }
  }
  const seedText = JSON.stringify(seed);
  for (const phrase of ['350+', '400+', 'Jul 2027', 'Nov 2024', '500+ participants', '500+ samples', '500+ Image', '500+ Annotated', '500+ Attendees', '500+ Participants']) {
    assert.ok(!seedText.includes(phrase), `gallery-data.json still contains "${phrase}"`);
  }
});

test('current profile facts present', () => {
  for (const phrase of ['May 2027', 'Aug 2026 – Present', 'Jul 2025 – Sep 2025',
    'Sep 2024 – Dec 2024', '500+ students and professionals', '5000+', 'Google Developers Group Islamabad',
    'Data &amp; AI', 'Python/SQL']) {
    assert.ok(indexHtml.includes(phrase), `index.html missing "${phrase}"`);
  }
});

test('no fabricated S&P claims (no BigQuery/Snowflake/Databricks/C# expertise)', () => {
  for (const phrase of ['BigQuery', 'Snowflake', 'Databricks', '2–4 years', '2-4 years']) {
    assert.ok(!indexHtml.includes(phrase), `index.html must not claim "${phrase}"`);
  }
});

test('gallery seed: unique ids, valid categories, safe image URLs', () => {
  const ids = seed.map(e => e.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const ev of seed) {
    assert.ok(['event', 'research', 'agency', 'credential'].includes(ev.category), ev.id);
    assert.ok(ev.title && ev.year, ev.id);
    for (const img of ev.images || []) assert.ok(core.isSafeUrl(img), `${ev.id}: ${img}`);
  }
});

/* ---------- HTML integrity ---------- */
test('all in-page anchors resolve to existing ids (index)', () => {
  const ids = new Set([...indexHtml.matchAll(/ id="([^"]+)"/g)].map(m => m[1]));
  const anchors = [...indexHtml.matchAll(/href="#([^"]+)"/g)].map(m => m[1]);
  for (const a of anchors) assert.ok(ids.has(a), `missing anchor target #${a}`);
});

test('no duplicate element ids (index/gallery/admin)', () => {
  for (const [name, html] of [['index', indexHtml], ['gallery', galleryHtml], ['admin', adminHtml]]) {
    const ids = [...html.matchAll(/ id="([^"]+)"/g)].map(m => m[1]);
    const dupes = ids.filter((id, i) => ids.indexOf(id) !== i);
    assert.deepEqual(dupes, [], `${name}.html duplicate ids: ${dupes}`);
  }
});

test('stack badge icons match their labels', () => {
  const badges = [...indexHtml.matchAll(/<div class="stack-badge">([\s\S]*?)<\/div>/g)].map(m => m[1]);
  assert.ok(badges.length >= 20, 'expected reorganized stack badges');
  for (const badge of badges) {
    const img = badge.match(/<img src="img\/tech\/([^"]+)"[^>]*alt="([^"]+)"/);
    if (!img) continue;
    const [, file, alt] = img;
    const aliases = { js: 'javascript', ts: 'typescript' };
    const stem = aliases[file.replace(/\.[^.]+$/, '').toLowerCase()] || file.replace(/\.[^.]+$/, '').toLowerCase();
    assert.ok(alt.toLowerCase().includes(stem) || stem.includes(alt.toLowerCase().split(' ')[0]),
      `icon ${file} does not match alt "${alt}"`);
  }
});

test('referenced local assets exist in repo tree', () => {
  // img/ may be sparse-excluded locally; check against git tree when present.
  let tree = null;
  try {
    tree = new Set(execSync('git ls-tree -r --name-only HEAD', { cwd: root, encoding: 'utf8' }).split('\n'));
  } catch (_) { /* not a git checkout */ }
  const refs = new Set();
  for (const html of [indexHtml, galleryHtml, adminHtml]) {
    for (const m of html.matchAll(/(?:src|href)="((?:img|data)\/[^"]+|talha-cv\.pdf|favicon\.svg)"/g)) refs.add(m[1]);
  }
  for (const ev of seed) for (const img of ev.images || []) if (!img.startsWith('http')) refs.add(img);
  for (const ref of refs) {
    const exists = existsSync(join(root, ref)) || (tree && tree.has(ref));
    assert.ok(exists, `referenced asset missing from repo: ${ref}`);
  }
});

test('external target=_blank links use rel=noopener', () => {
  for (const [name, html] of [['index', indexHtml], ['gallery', galleryHtml], ['admin', adminHtml]]) {
    for (const m of html.matchAll(/<a [^>]*target="_blank"[^>]*>/g)) {
      assert.ok(m[0].includes('rel="noopener'), `${name}.html: ${m[0].slice(0, 120)}`);
    }
  }
});

/* ---------- security ---------- */
test('no hardcoded admin credentials or demo login in admin page', () => {
  assert.ok(!/admin123|talha2026|DEMO CREDENTIALS/i.test(adminHtml));
  assert.ok(adminHtml.includes('/api/admin-verify'));
  assert.ok(!adminHtml.includes('localStorage'), 'admin must not use localStorage authority');
  assert.ok(!adminHtml.includes('/api/upload'), 'legacy base64 upload must be gone');
});

test('no private keys / secrets in live surface files', () => {
  const files = ['index.html', 'gallery.html', 'admin.html', 'server.js', 'vercel.json',
    'api/gallery.js', 'api/imagekit-auth.js', 'api/admin-verify.js', 'lib/gallery-core.js'];
  for (const f of files) {
    const text = read(f);
    assert.ok(!/private_[a-zA-Z0-9]{8,}/.test(text), `${f} contains a private key`);
    assert.ok(!/sk-[a-zA-Z0-9]{20,}/.test(text), `${f} contains an API secret`);
    assert.ok(!/-----BEGIN (RSA |EC )?PRIVATE KEY-----/.test(text), `${f} contains a PEM key`);
  }
});

test('gallery/admin escape user-entered fields (no raw ${ev.title} sinks)', () => {
  assert.ok(!galleryHtml.includes('${ev.title}'));
  assert.ok(!galleryHtml.includes('${ev.desc'));
  assert.ok(galleryHtml.includes('escapeHtml(ev.title)'));
  assert.ok(adminHtml.includes('escapeHtml(ev.title)'));
});

test('server.js: traversal protection + allowlist + no CORS wildcard', () => {
  const server = read('server.js');
  assert.ok(server.includes("relPath.startsWith('..')"));
  assert.ok(server.includes('isPublicPath'));
  assert.ok(!server.includes("Access-Control-Allow-Origin', '*'"));
  assert.ok(!server.includes('saveBase64Image'));
});

test('vercel.json: no catch-all rewrite swallowing /api, dist output', () => {
  const v = JSON.parse(read('vercel.json'));
  assert.equal(v.outputDirectory, 'dist');
  assert.ok(!JSON.stringify(v).includes('"routes"'), 'legacy routes must be gone');
  assert.ok(!JSON.stringify(v).includes('/index.html'), 'no SPA catch-all');
});

test('build allowlist excludes repo internals', () => {
  const build = read('scripts/build.mjs');
  for (const banned of ['portfolio.txt', 'server.js', 'docs/', '_includes']) {
    assert.ok(!build.includes(`'${banned}'`), `build must not copy ${banned}`);
  }
  assert.ok(build.includes("'index.html'") && build.includes("'data/gallery-data.json'"));
});

test('GSAP failure cannot trap the page (guard + preloader fallback, no unused ScrollTrigger)', () => {
  for (const html of [indexHtml, galleryHtml]) {
    assert.ok(html.includes("typeof window.gsap === 'undefined'"));
    assert.ok(!html.includes('ScrollTrigger.min.js'));
    assert.ok(!html.includes('registerPlugin(ScrollTrigger)'));
  }
  assert.ok(!indexHtml.includes('starCount'), 'dead GitHub stars fetch removed');
  assert.ok(!indexHtml.includes('temperature: 2'));
});

test('keyboard operability: drawer hidden when closed, chips are buttons, gallery cards focusable', () => {
  assert.ok(indexHtml.includes('visibility: hidden'));
  assert.ok(indexHtml.includes('<button type="button" class="query-chip"'));
  assert.ok(galleryHtml.includes("card.setAttribute('tabindex', '0')"));
  assert.ok(!galleryHtml.includes('<img src=""'));
});

test('project rows: valid onkeydown handlers, no malformed attributes (round-2 regression)', () => {
  assert.ok(!indexHtml.includes('))}\\"'), 'no extra-paren escaped-quote handler remnants');
  const rows = indexHtml.match(/<div class="project-row"[^>]*>/g) || [];
  assert.equal(rows.length, 7, 'seven project rows incl. PulseGrid');
  for (const row of rows) {
    assert.ok(!row.includes('\\"'), `no escaped quotes in row: ${row}`);
    const m = row.match(/onkeydown="if\(event\.key==='Enter'\|\|event\.key===' '\)\{event\.preventDefault\(\);openCaseModal\('(\w+)'\)\}"/);
    assert.ok(m, `balanced onkeydown handler in row: ${row}`);
    assert.ok(row.includes(`onclick="openCaseModal('${m[1]}')"`), 'onclick/onkeydown keys match');
    assert.ok(row.includes('aria-label="Open case study for '), 'aria-label present and quoted');
  }
  assert.ok(indexHtml.includes('pulsegrid: {'), 'PulseGrid case study present');
  assert.ok(indexHtml.includes('img/projects/thumbnail/pulsegrid.svg'), 'PulseGrid thumbnail wired');
});
