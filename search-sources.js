// Each source translates the same saved search into its own URL and reports
// fields that cannot be represented there. Company career sites can be added
// here without changing the saved-search format or card rendering.
const CareerSearchSources = (() => {
  const experienceParams = {
    none: 'noExperience',
    '1-3': 'between1And3',
    '3-6': 'between3And6',
    '6+': 'moreThan6'
  };
  const areaIds = { 'москва': '1', 'санкт-петербург': '2', 'спб': '2' };
  const employmentNames = { contract: 'Трудовой договор', civil: 'ГПХ', 'part-time': 'Совместительство' };

  function hh(search) {
    const url = new URL('https://hh.ru/search/vacancy');
    const applied = [];
    const unsupported = [];
    const query = [search.position, ...(search.keywords || [])].filter(Boolean).join(' ');
    if (query) {
      url.searchParams.set('text', query);
      if (search.position) applied.push('Должность');
      if (search.keywords?.length) applied.push('Ключевые слова');
    }
    if (search.experience && search.experience !== 'any') {
      const value = experienceParams[search.experience];
      if (value) {
        url.searchParams.set('experience', value);
        applied.push('Опыт');
      } else unsupported.push('Опыт');
    }
    if (search.city?.trim()) {
      const city = search.city.trim().toLocaleLowerCase('ru-RU').replace(/ё/g, 'е').replace(/\s+/g, ' ');
      const area = areaIds[city];
      if (area) {
        url.searchParams.set('area', area);
        applied.push('Город');
      } else unsupported.push(`Город «${search.city.trim()}»`);
    }
    if (Number.isInteger(search.minSalary) && search.minSalary >= 0) {
      url.searchParams.set('salary', String(search.minSalary));
      url.searchParams.set('currency', 'RUR');
      applied.push('Минимальная зарплата');
    }
    if (search.salaryOnly) {
      url.searchParams.append('label', 'with_salary');
      applied.push('Только с указанным доходом');
    }
    if (search.employment && search.employment !== 'any') {
      if (search.employment === 'contract') {
        url.searchParams.append('label', 'accept_labor_contract');
        applied.push('Трудовой договор');
      } else unsupported.push(employmentNames[search.employment] || 'Тип оформления');
    }
    return { url: url.href, applied, unsupported };
  }

  function ozon(search) {
    const url = new URL('https://career.ozon.ru/vacancy');
    const query = [search.position, ...(search.keywords || [])].filter(Boolean).join(' ');
    if (query) url.searchParams.set('query', query);
    const unsupported = [];
    if (search.experience && search.experience !== 'any') unsupported.push('Опыт');
    if (search.city?.trim()) unsupported.push(`Город «${search.city.trim()}»`);
    if (search.minSalary !== null) unsupported.push('Минимальная зарплата');
    if (search.salaryOnly) unsupported.push('Только с указанным доходом');
    if (search.employment && search.employment !== 'any') unsupported.push(employmentNames[search.employment] || 'Тип оформления');
    return { url: url.href, applied: query ? ['Должность', ...(search.keywords?.length ? ['Ключевые слова'] : [])] : [], unsupported };
  }

  const sources = [
    { id: 'hh', name: 'hh.ru', build: hh },
    { id: 'ozon', name: 'Ozon', build: ozon }
  ];

  return {
    list: () => sources.map(({ id, name }) => ({ id, name })),
    build: (id, search) => {
      const source = sources.find(item => item.id === id);
      if (!source) throw new Error(`Unknown search source: ${id}`);
      return source.build(search);
    }
  };
})();
