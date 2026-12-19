const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const scoring = require('../vacancy-scoring.js');
const source = require('../ozon-source.cjs');
const { createServer } = require('../server.cjs');
const filters = { position: 'Аналитик', keywords: ['SQL'], experience: '1-3', city: 'Москва', minSalary: null, salaryOnly: false, employment: 'any' };
const vacancy = { id: '123456789', title: 'Аналитик данных', description: 'Знание SQL', descriptionComplete: true, city: 'Москва', experience: '1-3', closed: false };
const response = data => async () => new Response(JSON.stringify(data));
test('all confirmed filters match, editing filters reranks the same data', () => {
  assert.equal(scoring.score(filters, vacancy).percent, 100);
  assert.equal(scoring.score(filters, vacancy).status, 'match');
  assert.equal(scoring.score({ ...filters, city: 'Казань' }, vacancy).status, 'mismatch');
  assert.equal(scoring.score({ ...filters, minSalary: 150000 }, vacancy).status, 'review');
});
test('keyword boundaries and partial credit, no SQL match in NoSQL', () => {
  assert.equal(scoring.contains('NoSQL C++', 'SQL'), false);
  assert.equal(scoring.contains('NoSQL C++', 'C#'), false);
  assert.equal(scoring.contains('C++ и SQL', 'C++'), true);
  const score = scoring.score({ position: 'Аналитик', keywords: ['SQL', 'Python'] }, vacancy);
  assert.equal(score.percent, 75);
  assert.equal(score.status, 'mismatch');
  assert.equal(scoring.score(filters, { ...vacancy, description: '', descriptionComplete: false }).status, 'review');
});
test('salary, contract and closed state stay honest', () => {
  assert.equal(scoring.score({ ...filters, salaryOnly: true }, { ...vacancy, salaryPublished: false }).status, 'mismatch');
  assert.equal(scoring.score({ ...filters, employment: 'contract' }, { ...vacancy, employment: 'Полная' }).status, 'review');
  assert.equal(scoring.score(filters, { ...vacancy, closed: true }).percent, null);
  for (const [salary, expected] of [
    [{ from: 200000, currency: 'RUB', period: 'unknown' }, 'unknown'],
    [{ from: 200000, currency: 'USD', period: 'month' }, 'unknown'],
    [{ from: 200000, currency: 'RUB', period: 'month' }, 'match'],
    [{ to: 100000, currency: 'RUB', period: 'month' }, 'mismatch'],
    [{ from: 100000, to: 200000, currency: 'RUB', period: 'month' }, 'unknown']]) {
    assert.equal(scoring.score({ ...filters, minSalary: 150000 }, { ...vacancy, salary }).checks.find(x => x.key === 'salary').state, expected);
  }
});
test('normalizer preserves metadata, removes active markup and private fields', () => {
  const item = source.normalizeItem({ hhId: 123456789, title: 'Аналитик', grade: 'Младший', matchedTags: ['SQL'], department: 'Офис' });
  const detail = source.normalizeDetail({ name: 'Аналитик', descr: '<script>bad()</script><p>SQL &amp; Python</p><p>Оформление по ТК РФ</p>', salary: { from: 0, to: 0 }, skills: [{ name: 'SQL' }], manager: { email: 'private' } }, item.id);
  const merged = { ...item, ...detail };
  assert.deepEqual(merged.levels, ['Младший']);
  assert.deepEqual(merged.tags, ['SQL']);
  assert.deepEqual(merged.technologies, ['SQL']);
  assert.deepEqual(merged.contracts, ['contract']);
  assert.equal(merged.salaryPublished, false);
  assert.equal(merged.description.includes('bad'), false);
  assert.equal('manager' in merged, false);
});
test('API pagination, closed vacancies and upstream errors', async () => {
  const page = await source.search('аналитик', 2, response({ items: [], meta: { page: 2, totalItems: 21, totalPages: 2 } }));
  assert.equal(page.meta.page, 2);
  await assert.rejects(source.search('a', 1, response({ items: [], meta: { page: 2, totalItems: 21, totalPages: 2 } })));
  assert.equal((await source.detail('123456789', response({ code: 3, message: 'Вакансия скрыта' }))).closed, true);
  await assert.rejects(source.detail('../secret', response({})), /Некорректный/);
  await assert.rejects(source.detail('123456789', async () => new Response('', { status: 403 })), /ограничил/);
  await assert.rejects(source.detail('123456789', async () => new Response('<html>error</html>')), /неожиданный/);
});
test('saved links support numeric and UUID ids without lookalike domains', () => {
  const context = vm.createContext({ URL, Intl });
  vm.runInContext(fs.readFileSync(require.resolve('../vacancy-sources.js'), 'utf8') + '\nglobalThis.sources = VacancySources;', context);
  for (const id of ['123456789', '31c12dfd-0636-4115-97e2-7fedeb3f2e7a']) {
    assert.equal(context.sources.resolve(`https://career.ozon.ru/vacancy/analitik-${id}`).id, id);
    assert.equal(context.sources.resolve(`https://career.ozon.ru/vacancy/${id}`).id, id);
  }
  assert.equal(context.sources.resolve('https://career.ozon.ru.evil/vacancy/123456789'), null);
});
test('Ozon level follows the title, then the site experience category', () => {
  const context = vm.createContext({ URL, Intl });
  vm.runInContext(fs.readFileSync(require.resolve('../vacancy-sources.js'), 'utf8') + '\nglobalThis.sources = VacancySources;', context);
  const level = data => context.sources.ozonLevel(data);
  for (const [experience, expected] of [
    ['none', 'Стажер / Junior'], ['1-3', 'Junior / Middle'],
    ['3-6', 'Senior / Lead'], ['6+', 'Lead / Head / Руководитель']
  ]) assert.equal(level({ title: 'Аналитик данных', experience }).value, expected);
  assert.equal(level({ title: 'Старший аналитик', experience: '1-3' }).value, 'Старший');
  assert.equal(level({ title: 'Junior Product Manager', experience: '3-6' }).value, 'Junior');
  assert.equal(level({ title: 'Аналитик данных', levels: ['Младший'] }).value, 'Младший');
  assert.equal(level({ title: 'Аналитик данных' }).value, 'Нет данных');
});
test('local server serves app only, rejects foreign origins and invalid queries', async () => {
  const server = createServer();
  const request = (url, headers = { host: '127.0.0.1:8080' }) => new Promise(resolve => {
    const result = {};
    server.emit('request', { url, headers, method: 'GET' }, { writeHead(code, headers) { result.code = code; result.headers = headers; }, end(body) { resolve({ ...result, body: String(body) }); } });
  });
  assert.equal((await request('/')).code, 200);
  assert.equal((await request('/.git/config')).code, 404);
  assert.equal((await request('/api/ozon/search?query=')).code, 400);
  assert.equal((await request('/api/ozon/search?query=a&page=-1')).code, 400);
  assert.equal((await request('/', { host: 'evil.test' })).code, 403);
  assert.equal((await request('/', { host: 'localhost:8080', origin: 'https://evil.test' })).code, 403);
});
