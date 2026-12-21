'use strict';
/**
 * POST /api/admin-verify  (admin password header required)
 * Lets the admin page validate the password against the server-side
 * ADMIN_PASSWORD environment variable instead of any hardcoded value,
 * and report whether ImageKit is configured yet.
 */
const core = require('../lib/gallery-core');

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return core.sendJson(res, 405, { error: 'Method not allowed. Use POST.' });
  }
  const cfg = core.envConfig();
  const ip = (req.headers && (req.headers['x-forwarded-for'] || '')).split(',')[0].trim() || (req.socket && req.socket.remoteAddress);
  if (!core.rateLimitAuth(ip)) {
    return core.sendJson(res, 429, { error: 'Too many attempts. Wait a minute and try again.' });
  }
  const auth = core.checkAdmin(req, cfg);
  if (!auth.ok) return core.sendJson(res, auth.status, { error: auth.error, configured: cfg.imagekitConfigured, missing: cfg.missingImagekit });
  return core.sendJson(res, 200, { ok: true, configured: cfg.imagekitConfigured, missing: cfg.missingImagekit });
};
