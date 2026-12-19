/* Shared by the browser and the local checks. No network or storage access. */
const VacancyScoring = (() => {
  const normalize = value => String(value ?? '').normalize('NFKC').toLocaleLowerCase('ru-RU').replace(/ё/g, 'е').replace(/\s+/g, ' ').trim();
  const words = value => normalize(value).match(/[\p{L}\p{N}]+(?:[+#]+)?/gu) || [];
  const experiences = { none: 'Нет опыта', '1-3': 'От 1 до 3 лет', '3-6': 'От 3 до 6 лет', '6+': 'Более 6 лет' };
  const contracts = { contract: 'Трудовой договор', civil: 'ГПХ', 'part-time': 'Совместительство' };
  const city = value => ({ 'спб': 'санкт-петербург', 'петербург': 'санкт-петербург' }[normalize(value)] || normalize(value).replace(/^г\.?\s+/, ''));

  function contains(text, phrase) {
    const needle = words(phrase), haystack = words(text);
    return needle.length > 0 && haystack.some((_, i) => needle.every((word, j) => haystack[i + j] === word));
  }

  function score(search, vacancy) {
    if (vacancy.closed === true) return { percent: null, status: 'closed', checks: [], matched: 0, total: 0, notes: [] };
    const checks = [];
    const add = (key, label, state, reason, credit = state === 'match' ? 1 : 0) => checks.push({ key, label, state, reason, credit });
    if (search.position?.trim()) {
      const requested = words(search.position);
      const matched = requested.length > 0 && requested.every(word => words(vacancy.title).includes(word));
      add('position', 'Должность', !vacancy.title ? 'unknown' : matched ? 'match' : 'mismatch',
        !vacancy.title ? 'Название не получено' : matched ? 'Все слова должности есть в названии' : 'Название не содержит все слова должности');
    }
    const keywords = [...new Set((search.keywords || []).map(normalize).filter(Boolean))];
    if (keywords.length) {
      const text = [vacancy.title, vacancy.description, ...(vacancy.technologies || []), ...(vacancy.tags || [])].join('\n');
      const found = keywords.filter(keyword => contains(text, keyword));
      const missing = keywords.filter(keyword => !found.includes(keyword));
      add('keywords', 'Ключевые слова', missing.length ? (vacancy.descriptionComplete ? 'mismatch' : 'unknown') : 'match',
        `Найдено ${found.length} из ${keywords.length}${missing.length ? `. ${vacancy.descriptionComplete ? 'Не найдены' : 'Не подтверждены'}: ${missing.join(', ')}` : ''}`,
        found.length / keywords.length);
    }
    if (search.experience && search.experience !== 'any') {
      add('experience', 'Опыт', !vacancy.experience ? 'unknown' : vacancy.experience === search.experience ? 'match' : 'mismatch',
        experiences[vacancy.experience] || 'Категория опыта не получена');
    }
    if (search.city?.trim()) {
      add('city', 'Город', !vacancy.city ? 'unknown' : city(vacancy.city) === city(search.city) ? 'match' : 'mismatch',
        vacancy.city || 'Город не указан');
    }
    if (Number.isFinite(search.minSalary) && search.minSalary >= 0) {
      const salary = vacancy.salary;
      let state = 'unknown', reason = 'Размер дохода не подтверждён';
      if (salary) {
        if (!['RUR', 'RUB'].includes(salary.currency)) reason = 'Валюта отличается от рублей или не указана';
        else if (salary.period !== 'month') reason = 'Месячный период выплаты не подтверждён';
        else if (salary.from != null && salary.from >= search.minSalary) {
          state = 'match'; reason = 'Нижняя граница дохода не ниже выбранной суммы';
        } else if (salary.to != null && salary.to < search.minSalary) {
          state = 'mismatch'; reason = 'Верхняя граница дохода ниже выбранной суммы';
        } else reason = 'Диапазон допускает меньший доход; сумму нужно уточнить';
      }
      add('salary', 'Минимальный доход', state, reason);
    }
    if (search.salaryOnly) {
      add('salaryOnly', 'Указанный доход', vacancy.salaryPublished == null ? 'unknown' : vacancy.salaryPublished ? 'match' : 'mismatch',
        vacancy.salaryPublished == null ? 'Наличие суммы не проверено' : vacancy.salaryPublished ? 'Сумма опубликована' : 'Сумма не указана');
    }
    if (search.employment && search.employment !== 'any') {
      const known = Array.isArray(vacancy.contracts) && vacancy.contracts.length > 0;
      const matches = known && vacancy.contracts.includes(search.employment);
      add('employment', 'Оформление', matches ? 'match' : 'unknown',
        matches ? `${contracts[search.employment]} указан в условиях` : 'Тип оформления не подтверждён; занятость его не определяет');
    }
    const notes = [...(vacancy.notes || [])];
    if (vacancy.closed !== false) notes.push('Актуальность вакансии не подтверждена');
    const matched = checks.reduce((sum, check) => sum + check.credit, 0);
    const status = checks.some(check => check.state === 'mismatch') ? 'mismatch' :
      checks.some(check => check.state === 'unknown') || notes.length || !checks.length ? 'review' : 'match';
    const raw = checks.length ? 100 * matched / checks.length : null;
    return { percent: raw == null ? null : matched < checks.length ? Math.min(99, Math.round(raw)) : 100,
      status, checks, matched, total: checks.length, notes };
  }

  function rank(search, vacancies) {
    const priority = { match: 0, review: 1, mismatch: 2, closed: 3 };
    return vacancies.map(vacancy => ({ vacancy, score: score(search, vacancy) })).sort((a, b) =>
      priority[a.score.status] - priority[b.score.status] || (b.score.percent ?? -1) - (a.score.percent ?? -1) ||
      a.vacancy.title.localeCompare(b.vacancy.title, 'ru') || a.vacancy.id.localeCompare(b.vacancy.id));
  }
  return { score, rank, contains };
})();
if (typeof module !== 'undefined') module.exports = VacancyScoring;
