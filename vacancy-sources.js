// Vacancy adapters are separate from search-link adapters: company career sites
// can support opening a search without supporting vacancy details, or vice versa.
const VacancySources = (() => {
  function resolveHh(raw) {
    let url;
    try { url = new URL(raw.trim()); } catch { return null; }
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    if (url.hostname !== 'hh.ru' && !url.hostname.endsWith('.hh.ru')) return null;
    const match = url.pathname.match(/^\/vacancy\/(\d{1,20})\/?$/);
    if (!match) return null;
    return { sourceId: 'hh', id: match[1], url: `https://hh.ru/vacancy/${match[1]}` };
  }

  function resolveOzon(raw) {
    let url;
    try { url = new URL(raw.trim()); } catch { return null; }
    if (url.protocol !== 'https:' || url.hostname !== 'career.ozon.ru') return null;
    const match = url.pathname.match(/^\/vacancy\/(?:[^/]+?-)?([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}|[1-9]\d{0,19})\/?$/i);
    if (!match) return null;
    const id = match[1].toLowerCase();
    return { sourceId: 'ozon', id, url: `https://career.ozon.ru${url.pathname.replace(/\/$/, '')}` };
  }

  function descriptionText(html) {
    if (typeof html !== 'string') return '';
    const template = document.createElement('template');
    template.innerHTML = html;
    const blocked = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'SVG', 'IFRAME', 'OBJECT']);
    const blocks = new Set(['P', 'DIV', 'UL', 'OL', 'LI', 'H1', 'H2', 'H3', 'H4', 'SECTION']);
    const parts = [];
    function walk(node) {
      if (node.nodeType === Node.TEXT_NODE) {
        parts.push(node.nodeValue);
        return;
      }
      if (node.nodeType !== Node.ELEMENT_NODE || blocked.has(node.nodeName)) return;
      if (node.nodeName === 'BR') { parts.push('\n'); return; }
      if (blocks.has(node.nodeName)) parts.push('\n');
      for (const child of node.childNodes) walk(child);
      if (blocks.has(node.nodeName)) parts.push('\n');
    }
    for (const child of template.content.childNodes) walk(child);
    return parts.join('').replace(/[^\S\n]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  }

  function salaryText(salary) {
    if (!salary || typeof salary !== 'object') return '';
    const from = Number.isFinite(salary.from) ? salary.from : null;
    const to = Number.isFinite(salary.to) ? salary.to : null;
    if (from === null && to === null) return '';
    const unit = { RUR: '₽', RUB: '₽', USD: '$', EUR: '€' }[salary.currency] || salary.currency || '';
    const number = new Intl.NumberFormat('ru-RU');
    const range = from !== null && to !== null ? `${number.format(from)}–${number.format(to)}` :
      from !== null ? `от ${number.format(from)}` : `до ${number.format(to)}`;
    return `${range} ${unit}`.trim();
  }

  function ozonLevel(data) {
    const title = typeof data.title === 'string' ? data.title : '';
    const explicit = [
      [/\b(?:intern|internship)\b|(?<![\p{L}])стаж[её]р(?:ка|ом|а)?(?![\p{L}])/iu, 'Стажер'],
      [/\bjunior\b|(?<![\p{L}])(?:джуниор|джун)(?![\p{L}])/iu, 'Junior'],
      [/(?<![\p{L}])младший(?![\p{L}])/iu, 'Младший'],
      [/\bmiddle\b|(?<![\p{L}])мидл(?![\p{L}])/iu, 'Middle'],
      [/\bsenior\b|(?<![\p{L}])сеньор(?![\p{L}])/iu, 'Senior'],
      [/(?<![\p{L}])старший(?![\p{L}])/iu, 'Старший'],
      [/\blead\b|(?<![\p{L}])(?:тимлид|лид)(?![\p{L}])/iu, 'Lead'],
      [/(?<![\p{L}])(?:ведущий|главный)(?![\p{L}])/iu, 'Ведущий'],
      [/\bhead\b/iu, 'Head'],
      [/(?<![\p{L}])(?:руководитель|начальник|директор)(?![\p{L}])/iu, 'Руководитель']
    ].find(([pattern]) => pattern.test(title));
    if (explicit) return { value: explicit[1], source: 'title' };
    const inferred = { none: 'Стажер / Junior', '1-3': 'Junior / Middle',
      '3-6': 'Senior / Lead', '6+': 'Lead / Head / Руководитель' }[data.experience];
    if (inferred) return { value: inferred, source: 'experience' };
    const levels = Array.isArray(data.levels) ? data.levels.filter(Boolean) : [];
    return { value: levels.join(', ') || 'Нет данных', source: levels.length ? 'site' : 'unknown' };
  }

  async function loadHh(ref, signal) {
    const response = await fetch(`https://api.hh.ru/vacancies/${ref.id}`, {
      headers: { Accept: 'application/json' }, signal
    });
    if (response.status === 404 || response.status === 410) throw new Error('Вакансия не найдена или удалена на hh.ru.');
    if (!response.ok) throw new Error('hh.ru сейчас не отдаёт данные вакансии. Повторите позже.');
    const data = await response.json();
    if (!data || typeof data !== 'object') throw new Error('hh.ru вернул неполные данные вакансии. Повторите позже.');
    return {
      title: typeof data.name === 'string' ? data.name : `Вакансия №${ref.id}`,
      employer: data.employer?.name || '',
      salary: salaryText(data.salary || data.salary_range),
      area: data.area?.name || '',
      experience: data.experience?.name || '',
      employment: data.employment?.name || '',
      schedule: data.schedule?.name || '',
      description: descriptionText(data.description),
      archived: data.archived === true
    };
  }

  function fromOzon(data) {
    const exp = { none: 'Нет опыта', '1-3': 'От 1 до 3 лет', '3-6': 'От 3 до 6 лет', '6+': 'Более 6 лет' };
    const level = ozonLevel(data);
    return { title: data.title || `Вакансия Ozon №${data.id}`, employer: 'Ozon',
      salary: salaryText(data.salary), area: data.city || '', experience: exp[data.experience] || '',
      employment: data.employment || '', schedule: (data.workFormat || []).join(', '),
      description: data.description || '', archived: data.closed === true,
      metadata: { 'Направление': data.directions || [], 'Особенности': data.technologies || [],
        'Теги': data.tags || [], [level.source === 'experience' ? 'Уровень по опыту' : 'Уровень']: level.value } };
  }
  async function loadOzon(ref, signal) {
    if (location.protocol === 'file:') throw new Error('Для загрузки Ozon откройте приложение по локальному адресу из инструкции запуска.');
    const response = await fetch(`/api/ozon/vacancy/${encodeURIComponent(ref.id)}`, { signal });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Не удалось загрузить вакансию Ozon.');
    return fromOzon(data);
  }

  const adapters = [
    { id: 'hh', name: 'hh.ru', resolve: resolveHh, load: loadHh },
    { id: 'ozon', name: 'Ozon', resolve: resolveOzon, load: loadOzon }
  ];

  return {
    fromOzon,
    ozonLevel,
    sourceName: id => adapters.find(adapter => adapter.id === id)?.name || id,
    resolve: raw => adapters.map(adapter => adapter.resolve(raw)).find(Boolean) || null,
    load: (ref, signal) => {
      const adapter = adapters.find(item => item.id === ref.sourceId);
      if (!adapter) throw new Error('Источник вакансии не поддерживается.');
      if (!adapter.load) throw new Error('Автоматическая загрузка данных Ozon пока недоступна. Откройте вакансию на сайте.');
      return adapter.load(ref, signal);
    }
  };
})();
