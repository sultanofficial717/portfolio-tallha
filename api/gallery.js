'use strict';
/**
 * /api/gallery
 *  GET  -> { events, source: 'imagekit'|'seed', configured }
 *  POST -> replace gallery events (admin password header required).
 *          Body: JSON array of events, or { events: [...] }.
 *          Persists to ImageKit as portfolio-gallery/gallery.json.
 *          Fails loudly (503) when ImageKit / ADMIN_PASSWORD env vars
 *          are not set — never reports a fake success.
 */
const core = require('../lib/gallery-core');

module.exports = async function handler(req, res) {
  const cfg = core.envConfig();

  if (req.method === 'GET') {
    try {
      const result = await core.fetchGallery(cfg);
      return core.sendJson(res, 200, result);
    } catch (err) {
      return core.sendJson(res, 500, { error: 'Could not load gallery data.' });
    }
  }

  if (req.method === 'POST') {
    const ip = (req.headers && (req.headers['x-forwarded-for'] || '')).split(',')[0].trim() || (req.socket && req.socket.remoteAddress);
    if (!core.rateLimitAuth(ip)) {
      return core.sendJson(res, 429, { error: 'Too many attempts. Wait a minute and try again.' });
    }
    const auth = core.checkAdmin(req, cfg);
    if (!auth.ok) return core.sendJson(res, auth.status, { error: auth.error });

    let body;
    try {
      body = await core.readJsonBody(req);
    } catch (err) {
      return core.sendJson(res, err.status || 400, { error: err.message });
    }
    const checked = core.validateGalleryData(body);
    if (!checked.ok) return core.sendJson(res, 400, { error: checked.error });

    try {
      const saved = await core.saveGallery(cfg, checked.events);
      return core.sendJson(res, 200, { ok: true, count: checked.events.length, source: 'imagekit', url: saved.url });
    } catch (err) {
      return core.sendJson(res, err.status || 502, { error: err.message, code: err.code || 'SAVE_FAILED' });
    }
  }

  res.setHeader('Allow', 'GET, POST');
  return core.sendJson(res, 405, { error: 'Method not allowed. Use GET or POST.' });
};
