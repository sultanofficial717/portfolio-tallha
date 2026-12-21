'use strict';
/**
 * POST /api/imagekit-auth  (admin password header required)
 * Returns short-lived signed parameters so the browser can upload a photo
 * directly to ImageKit. The ImageKit private key stays on the server.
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
  if (!auth.ok) return core.sendJson(res, auth.status, { error: auth.error });

  if (!cfg.imagekitConfigured) {
    return core.sendJson(res, 503, {
      error: 'ImageKit is not configured on the server. Set ' + cfg.missingImagekit.join(', ') + ' in Vercel environment variables, then redeploy.',
      code: 'IMAGEKIT_NOT_CONFIGURED',
      configured: false,
      missing: cfg.missingImagekit,
    });
  }
  return core.sendJson(res, 200, core.makeUploadAuth(cfg));
};
