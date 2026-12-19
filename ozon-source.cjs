const API = 'https://job-api.ozon.ru';
const ID = /^(?:[1-9]\d{0,19}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i;
const EXPERIENCE = { 'Нет опыта': 'none', 'От 1 года до 3 лет': '1-3', 'От 3 до 6 лет': '3-6', 'Более 6 лет': '6+' };
const clean = value => typeof value === 'string' ? value.trim() : '';
const names = values => [...new Set((Array.isArray(values) ? values : []).map(value =>
  typeof value === 'string' ? value.trim() : clean(value?.name || value?.title)).filter(Boolean))];

function plainText(html) {
  return clean(html).replace(/<(script|style|iframe|object|svg)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/<\/?(?:p|div|ul|ol|li|h[1-6]|br|section)\b[^>]*>/gi, '\n').replace(/<[^>]*>/g, '')
    .replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (whole, entity) => {
      const special = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
      if (special[entity.toLowerCase()]) return special[entity.toLowerCase()];
      const number = entity[1]?.toLowerCase() === 'x' ? parseInt(entity.slice(2), 16) : parseInt(entity.slice(1), 10);
      return number > 0 && number <= 0x10ffff ? String.fromCodePoint(number) : whole;
    }).replace(/[^\S\n]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

function normalizeItem(item) {
  if (!item || typeof item !== 'object') throw new Error('Ozon вернул некорректную вакансию.');
  const id = item.hhId > 0 ? String(item.hhId) : clean(item.internalUuid);
  if (!ID.test(id) || !clean(item.title)) throw new Error('Ozon изменил формат списка вакансий.');
  return { id, sourceId: 'ozon', url: `https://career.ozon.ru/vacancy/${id}`, title: clean(item.title),
    city: clean(item.city), experience: EXPERIENCE[clean(item.experience)] || null,
    employment: clean(item.employment), workFormat: names(item.workFormat),
    directions: names([item.department]), technologies: [], tags: names(item.matchedTags), levels: names([item.grade]),
    description: plainText(item.description), descriptionComplete: false, closed: null,
    salary: null, salaryPublished: null, contracts: [], notes: [], detailLoaded: false };
}

function normalizeDetail(data, id) {
  if (!data || !clean(data.name)) throw new Error('Ozon вернул неполные данные вакансии.');
  const description = plainText(data.descr);
  const from = Number.isFinite(data.salary?.from) && data.salary.from > 0 ? data.salary.from : null;
  const to = Number.isFinite(data.salary?.to) && data.salary.to > 0 ? data.salary.to : null;
  const hasSalary = from !== null || to !== null;
  const contracts = [];
  // Use only explicit contract wording, never infer it from full/part-time employment.
  const conditions = description.split(/[\n.!?]+/).filter(line => !/(?:^|\s)(?:не|без)\s/iu.test(line)).join('\n');
  if (/(?:оформлени[ея]|трудоустройство)\s+(?:строго\s+|официальное\s+)?по\s+ТК\s+РФ|(?:по|заключение)\s+трудов(?:ому|ого)\s+договор(?:у|а)/iu.test(conditions)) contracts.push('contract');
  if (/(?:оформлени[ея]|работа|договор)\s+(?:по\s+)?ГПХ|гражданско[- ]правов(?:ой|ому)\s+договор/iu.test(conditions)) contracts.push('civil');
  if (/по\s+совместительству/iu.test(conditions)) contracts.push('part-time');
  const notes = [];
  const experience = EXPERIENCE[clean(data.exp)] || null;
  const minimum = description.match(/опыт[^\n.!?]{0,80}?от\s+(\d+)(?:[-– ]х)?\s*(?:лет|год)/iu)?.[1];
  if (minimum && ((experience === '1-3' && Number(minimum) >= 3) || (experience === '6+' && Number(minimum) < 6))) {
    notes.push(`Категория опыта: ${data.exp}; в описании указан минимум ${minimum}. Уточните требования к стажу.`);
  }
  return { id, sourceId: 'ozon', url: `https://career.ozon.ru/vacancy/${id}`, title: clean(data.name),
    city: clean(data.city), experience, employment: clean(data.employment), workFormat: names(data.workFormat),
    directions: names([data.dep]), technologies: names(data.skills),
    description, descriptionComplete: typeof data.descr === 'string' && description.length > 0,
    closed: false, salary: hasSalary ? { from, to, currency: clean(data.salary.currency),
      gross: typeof data.salary.gross === 'boolean' ? data.salary.gross : null,
      // The public payload has no pay-period field: do not assume monthly income.
      period: 'unknown' } : null,
    salaryPublished: data.salary && typeof data.salary === 'object' ? hasSalary : null,
    contracts, notes, detailLoaded: true };
}

class SourceError extends Error {
  constructor(message, status = 502) { super(message); this.status = status; }
}

async function request(path, fetcher = fetch) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetcher(`${API}${path}`, { signal: controller.signal, redirect: 'error',
      headers: { Accept: 'application/json', 'User-Agent': 'CareerHub/0.1' } });
    if (response.status === 404 || response.status === 410) return { closed: true };
    if ([401, 403, 429].includes(response.status)) throw new SourceError('Ozon ограничил доступ к данным. Повторите позже.', 503);
    if (Number(response.headers.get('content-length')) > 2_000_000) throw new SourceError('Ответ Ozon слишком большой.');
    const reader = response.body.getReader();
    let length = 0;
    const chunks = [];
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      length += value.length;
      if (length > 2_000_000) { await reader.cancel(); throw new SourceError('Ответ Ozon слишком большой.'); }
      chunks.push(Buffer.from(value));
    }
    let data;
    try { data = JSON.parse(Buffer.concat(chunks).toString('utf8')); }
    catch { throw new SourceError('Ozon вернул неожиданный ответ. Повторите позже.'); }
    if (data.code === 3 && /вакансия (скрыта|не найдена)/iu.test(data.message)) return { closed: true };
    if (!response.ok || data.code) throw new SourceError('Не удалось получить данные Ozon. Повторите позже.');
    return data;
  } catch (error) {
    if (error instanceof SourceError) throw error;
    throw new SourceError(error.name === 'AbortError' ? 'Ozon не ответил вовремя. Повторите загрузку.' : 'Не удалось связаться с Ozon. Проверьте сеть и повторите загрузку.', 503);
  } finally { clearTimeout(timer); }
}

async function search(query, page, fetcher) {
  const params = new URLSearchParams({ query, 'meta.page': String(page), 'meta.limit': '20' });
  const data = await request(`/v2/vacancy?${params}`, fetcher);
  const meta = data.meta;
  if (!Array.isArray(data.items) || !meta || !Number.isInteger(meta.totalItems) || meta.totalItems < 0 ||
      !Number.isInteger(meta.totalPages) || meta.totalPages < 0 || meta.page !== page || data.items.length > 20) {
    throw new SourceError('Ozon изменил формат выдачи. Поиск временно недоступен.');
  }
  return { items: data.items.map(normalizeItem), meta: { page, perPage: 20, totalItems: meta.totalItems, totalPages: meta.totalPages }, fetchedAt: new Date().toISOString() };
}

async function detail(id, fetcher) {
  if (!ID.test(id)) throw new SourceError('Некорректный адрес вакансии.', 400);
  const data = await request(`/vacancy/${encodeURIComponent(id)}`, fetcher);
  return { ...(data.closed ? { id, closed: true, detailLoaded: true } : normalizeDetail(data, id)), fetchedAt: new Date().toISOString() };
}

module.exports = { search, detail, normalizeItem, normalizeDetail, plainText, SourceError, ID };
