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

  const adapters = [
    { id: 'hh', name: 'hh.ru', resolve: resolveHh, load: loadHh }
  ];

  return {
    sourceName: id => adapters.find(adapter => adapter.id === id)?.name || id,
    resolve: raw => adapters.map(adapter => adapter.resolve(raw)).find(Boolean) || null,
    load: (ref, signal) => {
      const adapter = adapters.find(item => item.id === ref.sourceId);
      if (!adapter) throw new Error('Источник вакансии не поддерживается.');
      return adapter.load(ref, signal);
    }
  };
})();
