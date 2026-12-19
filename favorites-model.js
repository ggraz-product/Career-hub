const FavoritesModel = (() => {
  const statuses = [
    { id: 'favorite', label: 'Добавлено в Избранное' },
    { id: 'resume-sent', label: 'Отправлено резюме' },
    { id: 'assignment-received', label: 'Получил тестовое задание' },
    { id: 'assignment-sent', label: 'Отправил тестовое задание' },
    { id: 'hr-interview', label: 'Интервью с HR' },
    { id: 'manager-interview', label: 'Интервью с нанимающим' },
    { id: 'waiting-feedback', label: 'Жду обратную связь' },
    { id: 'offer', label: 'Получил оффер' }
  ];
  const isStatus = value => statuses.some(status => status.id === value);
  const normalizeStatus = value => isStatus(value) ? value : 'favorite';
  const keyOf = ref => `${ref.sourceId}:${ref.id}`;

  function collect(searches) {
    const entries = new Map();
    for (const search of searches) {
      for (const ref of search.vacancies) {
        const key = keyOf(ref);
        if (!entries.has(key)) entries.set(key, { ref, searchNames: [] });
        entries.get(key).searchNames.push(search.position);
      }
    }
    return [...entries.values()];
  }

  function setStatus(searches, key, status) {
    if (!isStatus(status)) return null;
    return searches.map(search => ({ ...search, vacancies: search.vacancies.map(ref =>
      keyOf(ref) === key ? { ...ref, status } : ref) }));
  }

  function remove(searches, key) {
    return searches.map(search => ({ ...search, vacancies: search.vacancies.filter(ref => keyOf(ref) !== key) }));
  }

  function statusOf(searches, key) {
    return collect(searches).find(item => keyOf(item.ref) === key)?.ref.status || 'favorite';
  }

  return { statuses, normalizeStatus, keyOf, collect, setStatus, remove, statusOf };
})();
if (typeof module !== 'undefined') module.exports = FavoritesModel;
