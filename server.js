'use strict';
/**
 * Local development server. Production runs on Vercel (static dist/ +
 * serverless functions in /api); this mirrors that behaviour locally:
 *  - /api/gallery, /api/imagekit-auth, /api/admin-verify use the exact
 *    same handlers as production.
 *  - Static files are served from an allowlist (same as scripts/build.mjs)
 *    with path-traversal protection. Repo internals (server code, docs,
 *    portfolio.txt, .env, .git) are never served.
 *  - The old base64 /api/upload endpoint is gone: photos go directly to
 *    ImageKit from the browser. It returns 410 with an explanation.
 *
 * Local env: set IMAGEKIT_PUBLIC_KEY, IMAGEKIT_PRIVATE_KEY,
 * IMAGEKIT_URL_ENDPOINT and ADMIN_PASSWORD in your shell (see
 * .env.example). Without them the gallery serves seed data and admin
 * login/uploads fail with explicit configuration errors, exactly like
 * production.
 */
const http = require('http');
const fs = require('fs');
const path = require('path');

const galleryHandler = require('./api/gallery');
const imagekitAuthHandler = require('./api/imagekit-auth');
const adminVerifyHandler = require('./api/admin-verify');

const ROOT = __dirname;
const PORT = process.env.PORT || 8080;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.pdf': 'application/pdf',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
};

// Same public allowlist as the production build.
const PUBLIC_FILES = new Set([
  'index.html', 'gallery.html', 'admin.html', '404.html', 'favicon.svg',
  'talha-cv.pdf', 'resume.pdf', 'robots.txt', 'sitemap.xml',
  'data/gallery-data.json',
]);
const PUBLIC_DIRS = ['img'];

function isPublicPath(relPath) {
  if (PUBLIC_FILES.has(relPath)) return true;
  return PUBLIC_DIRS.some(dir => relPath === dir || relPath.startsWith(dir + '/'));
}

function sendJson(res, status, payload) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(payload));
}

function serveStatic(req, res, urlPath) {
  let decoded;
  try {
    decoded = decodeURIComponent(urlPath);
  } catch (_) {
    return sendJson(res, 400, { error: 'Malformed URL.' });
  }
  // Clean-URL aliases, mirroring Vercel cleanUrls.
  if (decoded === '/' || decoded === '') decoded = '/index.html';
  else if (decoded === '/gallery' || decoded === '/gallery/') decoded = '/gallery.html';
  else if (decoded === '/admin' || decoded === '/admin/') decoded = '/admin.html';
  else if (!path.extname(decoded) && PUBLIC_FILES.has(decoded.slice(1) + '.html')) decoded += '.html';

  const relPath = path.posix.normalize(decoded.replace(/^\/+/, ''));
  // Path traversal / hidden-file protection.
  if (relPath.startsWith('..') || relPath.split('/').some(part => part.startsWith('.'))) {
    return serve404(res);
  }
  if (!isPublicPath(relPath)) return serve404(res);

  const filePath = path.join(ROOT, relPath);
  if (!filePath.startsWith(ROOT + path.sep)) return serve404(res);

  fs.stat(filePath, (err, stats) => {
    if (err || !stats.isFile()) return serve404(res);
    const ext = path.extname(filePath).toLowerCase();
    const headers = { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' };
    if (ext === '.html' || ext === '.json') headers['Cache-Control'] = 'no-store';
    else if (relPath.startsWith('img/gallery/')) headers['Cache-Control'] = 'public, max-age=86400';
    else if (relPath.startsWith('img/')) headers['Cache-Control'] = 'public, max-age=31536000, immutable';
    if (relPath === 'admin.html') headers['X-Robots-Tag'] = 'noindex, nofollow';
    res.writeHead(200, headers);
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(filePath).pipe(res);
  });
}

function serve404(res) {
  const notFoundPath = path.join(ROOT, '404.html');
  fs.readFile(notFoundPath, (err, content) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end('<h1>404 Not Found</h1><p><a href="/">Back to Home</a></p>');
    }
    res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(content);
  });
}

const API_ROUTES = {
  '/api/gallery': galleryHandler,
  '/api/imagekit-auth': imagekitAuthHandler,
  '/api/admin-verify': adminVerifyHandler,
};

function handleRequest(req, res) {
  const urlPath = (req.url || '/').split('?')[0];

  if (API_ROUTES[urlPath]) {
    // Same-origin only: no CORS headers are emitted.
    Promise.resolve(API_ROUTES[urlPath](req, res)).catch(err => {
      console.error('API handler error:', err);
      if (!res.headersSent) sendJson(res, 500, { error: 'Internal server error.' });
    });
    return;
  }

  if (urlPath === '/api/upload') {
    return sendJson(res, 410, {
      error: 'This endpoint was removed. Photos are uploaded directly to ImageKit from the admin page using signed parameters from /api/imagekit-auth.',
    });
  }
  if (urlPath.startsWith('/api/')) {
    return sendJson(res, 404, { error: 'Unknown API endpoint.' });
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    return sendJson(res, 405, { error: 'Method not allowed.' });
  }
  serveStatic(req, res, urlPath);
}

function startServer(port) {
  const srv = http.createServer(handleRequest);
  srv.listen(port, process.env.HOST || '127.0.0.1', () => {
    console.log(`\nPortfolio running at http://localhost:${port}`);
    console.log('Gallery API: /api/gallery · Admin: /admin · Gallery: /gallery\n');
  });
  srv.on('error', err => {
    if (err.code === 'EADDRINUSE') {
      console.log(`Port ${port} in use, trying ${port + 1}...`);
      startServer(port + 1);
    } else {
      console.error('Server error:', err);
    }
  });
  return srv;
}

if (require.main === module) startServer(Number(PORT));

module.exports = { handleRequest, startServer, isPublicPath };
