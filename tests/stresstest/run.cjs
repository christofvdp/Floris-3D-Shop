// Start een kleine webserver op de repository en draait de stresstests van winkel en beheer.
// Gebruik: npm run stresstest   (eenmalig vooraf: npm install && npx playwright install chromium)
const http = require('http');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const ROOT = path.resolve(__dirname, '../..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.mp4': 'video/mp4' };

const server = http.createServer((req, res) => {
  const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/+/, '') || 'index.html';
  const file = path.join(ROOT, rel);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
  res.end(req.method === 'HEAD' ? undefined : fs.readFileSync(file));
});

const run = (script, env) => new Promise((resolve) => {
  spawn(process.execPath, [path.join(__dirname, script)], { stdio: 'inherit', env: { ...process.env, ...env } }).on('exit', resolve);
});

server.listen(0, async () => {
  const BASE = `http://localhost:${server.address().port}/`;
  let failed = false;
  for (const t of ['winkel.cjs', 'beheer.cjs']) {
    console.log(`\n=== ${t} (${BASE})`);
    if ((await run(t, { BASE })) !== 0) failed = true;
  }
  server.close();
  process.exit(failed ? 1 : 0);
});
