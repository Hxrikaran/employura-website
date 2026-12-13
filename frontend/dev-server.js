const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.FRONTEND_PORT) || 5173;
const ROOT = __dirname;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon'
};

const CLEAN_ROUTES = {
  '/': 'index.html',
  '/index': 'index.html',
  '/jobs': 'index.html',
  '/login': 'login.html',
  '/signin': 'login.html',
  '/saved': 'saved.html',
  '/applications': 'applications.html',
  '/profile': 'profile.html',
  '/company': 'company.html'
};

http.createServer((req, res) => {
  const reqPath = (req.url || '/').split('?')[0];
  const mapped = CLEAN_ROUTES[reqPath] || reqPath.replace(/^\/+/, '');
  const filePath = path.join(ROOT, mapped);

  if (!filePath.startsWith(ROOT) || !fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('404 Not Found');
    return;
  }

  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
  fs.createReadStream(filePath).pipe(res);
}).listen(PORT, '127.0.0.1', () => {
  console.log(`[Frontend] Static server running at http://localhost:${PORT}`);
  console.log(`[Frontend] Note: Set API_BASE_URL (e.g. localStorage.setItem('employura_api_base_url', 'http://localhost:3000')) if calling backend separately.`);
});
