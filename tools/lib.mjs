import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

export const ROOT = path.resolve(process.cwd());
export const CHROME = process.env.CHROME_PATH || '/usr/bin/google-chrome';
export const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
export const tokenOk = (t) => /^(github_pat_[A-Za-z0-9_]{20,250}|ghp_[A-Za-z0-9]{30,60})$/.test(t);

async function api(token, p) {
  const res = await fetch((process.env.GH_API || 'https://api.github.com') + p, { headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' } });
  if (res.status === 401 || res.status === 403) throw new Error('權杖失效或沒有 Gists 權限');
  if (!res.ok) throw new Error('GitHub API ' + res.status);
  return res.json();
}

export async function findGist(token, file) {
  for (let page = 1; page <= 5; page++) {
    const list = await api(token, '/gists?per_page=100&page=' + page);
    if (!Array.isArray(list) || !list.length) break;
    const g = list.find((x) => x && x.files && x.files[file]);
    if (g) return g.id;
  }
  return null;
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.json': 'application/json', '.svg': 'image/svg+xml' };
export function serve() {
  const srv = http.createServer((req, res) => {
    let p;
    try { p = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch (e) { res.writeHead(400); return res.end(); }
    if (p === '/') p = '/index.html';
    const full = path.resolve(ROOT, '.' + p);
    if (!full.startsWith(ROOT + path.sep) || full.includes(path.sep + '.git') || full.includes(path.sep + 'node_modules')) { res.writeHead(404); return res.end(); }
    fs.readFile(full, (err, buf) => {
      if (err) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(full)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      res.end(buf);
    });
  });
  return new Promise((r) => srv.listen(0, '127.0.0.1', () => r(srv)));
}
