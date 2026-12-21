'use strict';
/**
 * Shared core for the Experience Gallery API.
 *
 * Used by the Vercel serverless functions in /api and by the local dev
 * server (server.js) so both behave identically.
 *
 * Storage design (no extra accounts beyond ImageKit):
 *  - Photos are uploaded by the browser directly to ImageKit using
 *    short-lived signed parameters minted here (private key never leaves
 *    the server).
 *  - Gallery metadata (the event list) is stored as a single JSON file on
 *    ImageKit itself (fixed folder/name, overwritten on each save), and
 *    read back through the ImageKit URL endpoint with a cache-busting
 *    query parameter. When ImageKit is not configured, reads fall back to
 *    the bundled seed in data/gallery-data.json and writes fail loudly
 *    with a 503 instead of pretending to succeed.
 *
 * Note: overwriting the same ImageKit file creates a new file version;
 * ImageKit keeps a bounded version history (documented limit: 100
 * versions per file), which is ample for a personal gallery but worth
 * knowing — see docs/QA_AUDIT_REPORT.md.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const IMAGEKIT_UPLOAD_URL = 'https://upload.imagekit.io/api/v1/files/upload';
const GALLERY_FOLDER = '/portfolio-gallery';
const GALLERY_FILE_NAME = 'gallery.json';
const MAX_EVENTS = 200;
const MAX_IMAGES_PER_EVENT = 30;
const MAX_FIELD_LENGTH = 4000;
const CATEGORIES = new Set(['event', 'research', 'agency', 'credential']);

function envConfig(env = process.env) {
  const cfg = {
    publicKey: (env.IMAGEKIT_PUBLIC_KEY || '').trim(),
    privateKey: (env.IMAGEKIT_PRIVATE_KEY || '').trim(),
    urlEndpoint: (env.IMAGEKIT_URL_ENDPOINT || '').trim().replace(/\/+$/, ''),
    adminPassword: env.ADMIN_PASSWORD || '',
  };
  cfg.imagekitConfigured = Boolean(cfg.publicKey && cfg.privateKey && cfg.urlEndpoint);
  cfg.adminConfigured = Boolean(cfg.adminPassword);
  cfg.missingImagekit = [
    ['IMAGEKIT_PUBLIC_KEY', cfg.publicKey],
    ['IMAGEKIT_PRIVATE_KEY', cfg.privateKey],
    ['IMAGEKIT_URL_ENDPOINT', cfg.urlEndpoint],
  ].filter(([, v]) => !v).map(([k]) => k);
  return cfg;
}

/** Constant-time string comparison that also handles unequal lengths. */
function safeEqual(a, b) {
  const ba = Buffer.from(String(a == null ? '' : a), 'utf8');
  const bb = Buffer.from(String(b == null ? '' : b), 'utf8');
  // Hash both sides so timingSafeEqual always sees equal-length buffers.
  const ha = crypto.createHash('sha256').update(ba).digest();
  const hb = crypto.createHash('sha256').update(bb).digest();
  return crypto.timingSafeEqual(ha, hb) && ba.length > 0;
}

function checkAdmin(req, cfg) {
  if (!cfg.adminConfigured) {
    return { ok: false, status: 503, error: 'Admin access is not configured on the server (ADMIN_PASSWORD environment variable is not set).' };
  }
  const provided = (req.headers && (req.headers['x-admin-password'] || req.headers['X-Admin-Password'])) || '';
  if (!safeEqual(provided, cfg.adminPassword)) {
    return { ok: false, status: 401, error: 'Invalid admin password.' };
  }
  return { ok: true };
}

/** ImageKit client-upload signature: HMAC-SHA1 of token+expire, private key as key. */
function signUpload(privateKey, token, expire) {
  return crypto.createHmac('sha1', privateKey).update(token + expire).digest('hex');
}

function makeUploadAuth(cfg, nowSeconds = Math.floor(Date.now() / 1000)) {
  const token = crypto.randomUUID();
  const expire = nowSeconds + 30 * 60; // 30 minutes; ImageKit requires < 1 hour
  return {
    publicKey: cfg.publicKey,
    token,
    expire,
    signature: signUpload(cfg.privateKey, token, expire),
    urlEndpoint: cfg.urlEndpoint,
    folder: GALLERY_FOLDER + '/uploads',
    uploadUrl: IMAGEKIT_UPLOAD_URL,
  };
}

function galleryJsonUrl(cfg) {
  return cfg.urlEndpoint + GALLERY_FOLDER + '/' + GALLERY_FILE_NAME;
}

function isSafeUrl(value, { allowRelative = true } = {}) {
  if (typeof value !== 'string' || value.length === 0 || value.length > 2048) return false;
  if (/[\s<>"'`\\]/.test(value)) return false;
  if (/^https:\/\//i.test(value) || /^http:\/\//i.test(value)) return true;
  if (/^(javascript|data|vbscript|file):/i.test(value)) return false;
  if (allowRelative && /^[a-z0-9._~/-]+(\?[a-z0-9._~=&%+-]*)?(#[a-z0-9._~-]*)?$/i.test(value)) return true;
  if (allowRelative && /^mailto:[^\s@]+@[^\s@]+\.[^\s@]+$/i.test(value)) return true;
  return false;
}

function cleanString(value, max = MAX_FIELD_LENGTH) {
  return typeof value === 'string' ? value.slice(0, max) : '';
}

/**
 * Validate + normalize a gallery payload. Returns { ok, events } or
 * { ok:false, error }. Rejects embedded base64/data URLs so a save can
 * never silently bloat or bypass ImageKit storage.
 */
function validateGalleryData(input) {
  const events = Array.isArray(input) ? input : (input && Array.isArray(input.events) ? input.events : null);
  if (!events) return { ok: false, error: 'Expected a JSON array of gallery events (or { "events": [...] }).' };
  if (events.length > MAX_EVENTS) return { ok: false, error: `Too many events (max ${MAX_EVENTS}).` };

  const seenIds = new Set();
  const normalized = [];
  for (let i = 0; i < events.length; i++) {
    const ev = events[i];
    if (!ev || typeof ev !== 'object' || Array.isArray(ev)) {
      return { ok: false, error: `Event at index ${i} is not an object.` };
    }
    const id = cleanString(ev.id, 120).trim();
    const title = cleanString(ev.title, 300).trim();
    if (!id) return { ok: false, error: `Event at index ${i} is missing an id.` };
    if (!title) return { ok: false, error: `Event "${id}" is missing a title.` };
    if (seenIds.has(id)) return { ok: false, error: `Duplicate event id "${id}".` };
    seenIds.add(id);

    const category = CATEGORIES.has(ev.category) ? ev.category : 'event';
    const images = Array.isArray(ev.images) ? ev.images : [];
    if (images.length > MAX_IMAGES_PER_EVENT) {
      return { ok: false, error: `Event "${id}" has too many images (max ${MAX_IMAGES_PER_EVENT}).` };
    }
    for (const img of images) {
      if (typeof img === 'string' && img.startsWith('data:')) {
        return { ok: false, error: `Event "${id}" contains an embedded base64 image. Upload photos to ImageKit first, then save.` };
      }
      if (!isSafeUrl(img)) return { ok: false, error: `Event "${id}" contains an invalid image URL.` };
    }

    const tags = (Array.isArray(ev.tags) ? ev.tags : []).slice(0, 20).map(t => cleanString(t, 120)).filter(Boolean);
    const facts = (Array.isArray(ev.facts) ? ev.facts : []).slice(0, 12)
      .filter(f => f && typeof f === 'object')
      .map(f => ({ title: cleanString(f.title, 120), value: cleanString(f.value, 500) }));
    const actions = (Array.isArray(ev.actions) ? ev.actions : []).slice(0, 6)
      .filter(a => a && typeof a === 'object' && isSafeUrl(a.url))
      .map(a => ({ label: cleanString(a.label, 160) || 'Open', url: a.url, primary: Boolean(a.primary) }));

    normalized.push({
      id,
      title,
      category,
      year: cleanString(ev.year, 60),
      role: cleanString(ev.role, 300),
      subtitle: cleanString(ev.subtitle, 500),
      desc: cleanString(ev.desc),
      tags,
      images: images.slice(),
      facts,
      actions,
    });
  }
  return { ok: true, events: normalized };
}

function loadSeed(seedPath) {
  const candidates = seedPath ? [seedPath] : [
    path.join(__dirname, '..', 'data', 'gallery-data.json'),
    path.join(process.cwd(), 'data', 'gallery-data.json'),
  ];
  for (const p of candidates) {
    try {
      const parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
      const checked = validateGalleryData(parsed);
      if (checked.ok) return checked.events;
    } catch (_) { /* try next candidate */ }
  }
  return [];
}

/**
 * Read gallery events. Prefers the ImageKit-stored JSON; falls back to the
 * bundled seed when ImageKit is unconfigured or the file does not exist yet.
 */
async function fetchGallery(cfg, { fetchImpl = globalThis.fetch, seedPath } = {}) {
  if (cfg.imagekitConfigured && typeof fetchImpl === 'function') {
    try {
      const url = galleryJsonUrl(cfg) + '?v=' + Date.now();
      const res = await fetchImpl(url, { headers: { Accept: 'application/json' } });
      if (res.ok) {
        const data = await res.json();
        const checked = validateGalleryData(data);
        if (checked.ok) return { events: checked.events, source: 'imagekit', configured: true };
      }
      // 404 = nothing saved yet -> seed is the correct starting point.
    } catch (_) { /* network error -> seed fallback below */ }
  }
  return { events: loadSeed(seedPath), source: 'seed', configured: cfg.imagekitConfigured };
}

/** Persist gallery events as gallery.json on ImageKit (server-side upload). */
async function saveGallery(cfg, events, { fetchImpl = globalThis.fetch } = {}) {
  if (!cfg.imagekitConfigured) {
    const err = new Error('ImageKit is not configured on the server. Set ' + cfg.missingImagekit.join(', ') + ' in Vercel environment variables, then redeploy.');
    err.status = 503;
    err.code = 'IMAGEKIT_NOT_CONFIGURED';
    throw err;
  }
  const form = new FormData();
  const json = JSON.stringify(events, null, 2);
  form.append('file', new Blob([json], { type: 'application/json' }), GALLERY_FILE_NAME);
  form.append('fileName', GALLERY_FILE_NAME);
  form.append('folder', GALLERY_FOLDER);
  form.append('useUniqueFileName', 'false');
  form.append('overwriteFile', 'true');

  const auth = 'Basic ' + Buffer.from(cfg.privateKey + ':', 'utf8').toString('base64');
  const res = await fetchImpl(IMAGEKIT_UPLOAD_URL, {
    method: 'POST',
    headers: { Authorization: auth },
    body: form,
  });
  let body = null;
  try { body = await res.json(); } catch (_) { /* non-JSON error body */ }
  if (!res.ok) {
    const detail = (body && (body.message || body.error)) || ('HTTP ' + res.status);
    const err = new Error('ImageKit rejected the gallery save: ' + detail);
    err.status = 502;
    throw err;
  }
  return { url: (body && body.url) || galleryJsonUrl(cfg), fileId: body && body.fileId };
}

/** Minimal req/res helpers shared by Vercel handlers and local server. */
function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  if (typeof res.status === 'function' && typeof res.json === 'function') {
    // Vercel / Express-style response
    res.setHeader('Cache-Control', 'no-store');
    return res.status(status).json(payload);
  }
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(body);
}

async function readJsonBody(req, maxBytes = 1024 * 1024) {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === 'string') {
      if (Buffer.byteLength(req.body) > maxBytes) throw Object.assign(new Error('Request body too large.'), { status: 413 });
      try { return JSON.parse(req.body); } catch (_) { throw Object.assign(new Error('Invalid JSON body.'), { status: 400 }); }
    }
    return req.body; // already parsed by the platform
  }
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > maxBytes) throw Object.assign(new Error('Request body too large.'), { status: 413 });
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  if (!raw.trim()) return null;
  try { return JSON.parse(raw); } catch (_) { throw Object.assign(new Error('Invalid JSON body.'), { status: 400 }); }
}

// Best-effort per-instance rate limit for auth attempts (serverless
// instances are ephemeral, so this slows brute force but is not a
// substitute for a strong ADMIN_PASSWORD).
const authAttempts = new Map();
function rateLimitAuth(ip, now = Date.now(), limit = 20, windowMs = 60 * 1000) {
  const key = ip || 'unknown';
  const hits = (authAttempts.get(key) || []).filter(t => now - t < windowMs);
  hits.push(now);
  authAttempts.set(key, hits);
  return hits.length <= limit;
}

module.exports = {
  IMAGEKIT_UPLOAD_URL,
  GALLERY_FOLDER,
  GALLERY_FILE_NAME,
  CATEGORIES,
  envConfig,
  safeEqual,
  checkAdmin,
  signUpload,
  makeUploadAuth,
  galleryJsonUrl,
  isSafeUrl,
  validateGalleryData,
  loadSeed,
  fetchGallery,
  saveGallery,
  sendJson,
  readJsonBody,
  rateLimitAuth,
};
