const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const ozon = require('./ozon-source.cjs');
const ROOT = __dirname;
const staticFiles = new Set(['index.html', 'styles.css', 'app.js', 'search.js', 'search-sources.js', 'vacancy-sources.js', 'vacancy-chips.js', 'favorites-model.js', 'vacancy-scoring.js', 'ozon-search.js']);
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.woff2': 'font/woff2', '.woff': 'font/woff', '.svg': 'image/svg+xml' };
let active = 0;
const cache = new Map(), pending = new Map();

async function cached(key, action) {
  const found = cache.get(key);
  if (found && found.until > Date.now()) return found.value;
  if (pending.has(key)) return pending.get(key);
  if (active >= 4) throw new ozon.SourceError('Уже выполняется несколько загрузок. Повторите через несколько секунд.', 429);
  active++;
  const task = action().then(value => {
    if (cache.size >= 300) cache.delete(cache.keys().next().value);
    cache.set(key, { value, until: Date.now() + 60000 });
    return value;
  }).finally(() => { active--; pending.delete(key); });
  pending.set(key, task);
  return task;
}

function json(response, code, value) {
  response.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  response.end(JSON.stringify(value));
}

function createServer() {
  return http.createServer(async (req, res) => {
    try {
      if (!/^(?:127\.0\.0\.1|localhost)(?::\d+)?$/.test(req.headers.host || '')) return json(res, 403, { error: 'Доступ разрешён только с этого компьютера.' });
      const origin = `http://${req.headers.host}`;
      if (req.headers.origin && req.headers.origin !== origin) return json(res, 403, { error: 'Откройте приложение с локального адреса.' });
      if (!['GET', 'HEAD'].includes(req.method)) return json(res, 405, { error: 'Метод не поддерживается.' });
      const url = new URL(req.url, origin);
      if (url.pathname === '/api/ozon/search') {
        const query = url.searchParams.get('query')?.trim() || '';
        const page = Number(url.searchParams.get('page') || '1');
        if (!query || query.length > 80 || !Number.isInteger(page) || page < 1 || page > 100) return json(res, 400, { error: 'Проверьте должность и номер страницы.' });
        return json(res, 200, await cached(`search:${query}:${page}`, () => ozon.search(query, page)));
      }
      const match = url.pathname.match(/^\/api\/ozon\/vacancy\/([^/]+)$/);
      if (match) {
        if (!ozon.ID.test(match[1])) return json(res, 400, { error: 'Некорректная ссылка на вакансию.' });
        return json(res, 200, await cached(`detail:${match[1]}`, () => ozon.detail(match[1])));
      }
      const file = decodeURIComponent(url.pathname === '/' ? 'index.html' : url.pathname.slice(1));
      if (!staticFiles.has(file) && !/^assets\/fonts\/[\w.-]+\.(?:woff2?|ttf)$/.test(file)) return json(res, 404, { error: 'Страница не найдена.' });
      const data = await fs.readFile(path.join(ROOT, file));
      res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store' });
      res.end(req.method === 'HEAD' ? undefined : data);
    } catch (error) {
      json(res, error.status || (error.code === 'ENOENT' ? 404 : 502), { error: error instanceof ozon.SourceError ? error.message : 'Не удалось выполнить запрос. Повторите позже.' });
    }
  });
}
if (require.main === module) {
  const port = Number(process.env.CAREER_PORT || 8080);
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('CAREER_PORT должен быть от 1024 до 65535.');
  createServer().listen(port, '127.0.0.1', () => console.log(`Карьера рядом: http://127.0.0.1:${port}`));
}
module.exports = { createServer };
