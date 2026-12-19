const OzonSearch = (() => {
  const states = new Map();
  const queue = [];
  let running = 0;
  const labels = { match: 'Условия совпадают', review: 'Нужно уточнить', mismatch: 'Есть несовпадения', closed: 'Вакансия закрыта' };
  const fieldLabels = { match: 'Совпадает', unknown: 'Неизвестно', mismatch: 'Не совпадает' };
  const experience = { none: 'Нет опыта', '1-3': 'От 1 до 3 лет', '3-6': 'От 3 до 6 лет', '6+': 'Более 6 лет' };
  const vacancyDialog = document.getElementById('ozon-vacancy-dialog');
  const vacancyDialogContent = document.getElementById('ozon-vacancy-content');
  document.getElementById('close-ozon-vacancy').addEventListener('click', () => vacancyDialog.close());
  vacancyDialog.addEventListener('click', event => { if (event.target === vacancyDialog) vacancyDialog.close(); });

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }
  function button(text, action, secondary = true) {
    const node = element('button', `button ${secondary ? 'secondary' : 'primary'}`, text);
    node.type = 'button'; node.addEventListener('click', action);
    return node;
  }

  function pump() {
    while (running < 3 && queue.length) {
      const task = queue.shift();
      running++;
      task.run().then(task.resolve, task.reject).finally(() => { running--; pump(); });
    }
  }
  function request(url, signal) {
    return new Promise((resolve, reject) => {
      queue.push({ resolve, reject, run: async () => {
        if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
        const controller = new AbortController();
        const abort = () => controller.abort();
        signal.addEventListener('abort', abort, { once: true });
        const timeout = setTimeout(abort, 22000);
        try {
          const response = await fetch(url, { signal: controller.signal, headers: { Accept: 'application/json' } });
          let data;
          try { data = await response.json(); } catch { throw new Error('Сервис поиска недоступен. Проверьте запуск приложения.'); }
          if (!response.ok) throw new Error(data.error || 'Не удалось получить вакансии Ozon.');
          return data;
        } catch (error) {
          if (controller.signal.aborted && !signal.aborted) throw new Error('Время ожидания Ozon истекло. Повторите загрузку.');
          if (error instanceof TypeError) throw new Error('Не удалось связаться с сервисом поиска. Проверьте сеть и запуск приложения.');
          throw error;
        } finally { clearTimeout(timeout); signal.removeEventListener('abort', abort); }
      } });
      pump();
    });
  }

  function update(state) {
    for (const host of document.querySelectorAll('[data-ozon-search]')) {
      if (host.dataset.ozonSearch === state.id) host.replaceChildren(...content(state));
    }
  }

  async function enrich(state, items, generation, signal) {
    await Promise.all(items.map(async item => {
      try {
        const data = await request(`/api/ozon/vacancy/${encodeURIComponent(item.id)}`, signal);
        if (generation !== state.generation) return;
        state.items.set(item.id, { ...item, ...data, detailError: null });
      } catch (error) {
        if (error.name === 'AbortError' || generation !== state.generation) return;
        state.items.set(item.id, { ...item, detailError: error.message, notes: [error.message] });
      } finally {
        if (generation === state.generation) {
          state.completed++;
          for (const host of document.querySelectorAll('[data-ozon-search]')) {
            if (host.dataset.ozonSearch === state.id) {
              const status = host.querySelector('.ozon-load-status');
              if (status) status.textContent = `Проверяем вакансии: ${state.completed} из ${state.batchSize}…`;
            }
          }
        }
      }
    }));
  }

  async function load(state, nextPage = false, retry = false) {
    if (state.loading) return;
    state.controller?.abort();
    const controller = new AbortController();
    state.controller = controller;
    const generation = ++state.generation;
    state.loading = true; state.error = ''; state.completed = 0; state.batchSize = 0;
    state.stopped = false;
    if (!nextPage && !retry) { state.items.clear(); state.hiddenIds.clear(); state.meta = null; state.page = 0; state.visible = 5; }
    update(state);
    try {
      let items;
      if (retry) items = [...state.items.values()].filter(item => item.detailError || !item.detailLoaded);
      else {
        const data = await request(`/api/ozon/search?${new URLSearchParams({ query: state.query, page: String(state.page + 1) })}`, controller.signal);
        if (generation !== state.generation) return;
        if (!Array.isArray(data.items) || !data.meta) throw new Error('Сервис поиска вернул неполные данные.');
        state.meta = data.meta; state.page = data.meta.page; state.fetchedAt = data.fetchedAt;
        items = data.items;
        for (const item of items) state.items.set(item.id, item);
      }
      state.batchSize = items.length;
      update(state);
      await enrich(state, items, generation, controller.signal);
    } catch (error) {
      if (generation === state.generation && error.name !== 'AbortError') state.error = error.message;
    } finally {
      if (generation === state.generation) { state.loading = false; update(state); }
    }
  }

  function stop(state) {
    state.controller?.abort(); state.generation++; state.loading = false; state.stopped = true;
    for (const [id, item] of state.items) {
      if (!item.detailLoaded) state.items.set(id, { ...item, detailError: 'Загрузка остановлена. Данные не проверены.', notes: ['Загрузка остановлена. Данные не проверены.'] });
    }
    update(state);
  }

  function vacancyMeta(vacancy, detailed = false) {
    const meta = element('dl', 'saved-vacancy-meta');
    const salary = vacancy.salary;
    const salaryText = salary ? [salary.from != null ? `от ${new Intl.NumberFormat('ru-RU').format(salary.from)}` : '',
      salary.to != null ? `до ${new Intl.NumberFormat('ru-RU').format(salary.to)}` : '', salary.currency,
      salary.gross === true ? 'до налогов' : salary.gross === false ? 'на руки' : '',
      salary.period === 'month' ? 'в месяц' : 'период не указан'].filter(Boolean).join(' ') : vacancy.salaryPublished === false ? 'Не указана' : 'Нет данных';
    const level = VacancySources.ozonLevel(vacancy);
    const rows = [
      ['Зарплата', salaryText], ['Направление', vacancy.directions || []],
      ['Особенности', vacancy.technologies || []], ['Теги', vacancy.tags || []],
      [level.source === 'experience' ? 'Уровень по опыту' : 'Уровень', level.value]
    ];
    if (detailed) rows.unshift(['Город', vacancy.city], ['Опыт', experience[vacancy.experience]],
      ['Занятость', vacancy.employment], ['Формат работы', (vacancy.workFormat || []).join(', ')]);
    for (const [label, value] of rows) {
      if (!value || ((label === 'Особенности' || label === 'Теги') && Array.isArray(value) && !value.length)) continue;
      const row = element('div');
      const description = element('dd');
      if (!VacancyChips.fill(description, label, value)) description.textContent = value;
      row.append(element('dt', '', label), description); meta.append(row);
    }
    return meta;
  }

  function saveButton(state, vacancy) {
    const saved = state.search.vacancies.some(item => item.sourceId === 'ozon' && item.id === vacancy.id);
    const save = button(saved ? 'Сохранена' : 'Сохранить вакансию', () => {
      state.onSave(vacancy);
      if (state.search.vacancies.some(item => item.sourceId === 'ozon' && item.id === vacancy.id)) {
        save.textContent = 'Сохранена';
        save.disabled = true;
      }
    });
    save.disabled = saved || state.search.vacancies.length >= 20;
    if (!saved && save.disabled) save.title = 'В карточке уже сохранено 20 вакансий';
    return save;
  }

  function sourceLink(vacancy) {
    const source = element('a', 'saved-vacancy-link', 'Открыть на Ozon');
    source.href = vacancy.url; source.target = '_blank'; source.rel = 'noopener noreferrer';
    return source;
  }

  function showDescription(state, vacancy, score) {
    vacancyDialogContent.replaceChildren();
    const heading = element('h2', '', vacancy.title);
    heading.id = 'ozon-vacancy-title';
    vacancyDialogContent.append(heading,
      element('span', `ozon-score is-${score.status}`, `${score.percent ?? '—'}% · ${labels[score.status]}`),
      vacancyMeta(vacancy, true), element('h3', 'ozon-vacancy-description-title', 'Полное описание'));
    vacancyDialogContent.append(element('div', 'ozon-vacancy-description',
      vacancy.description || vacancy.detailError || 'Описание вакансии пока недоступно. Повторите загрузку данных Ozon.'));
    const actions = element('div', 'ozon-actions ozon-vacancy-dialog-actions');
    const source = sourceLink(vacancy);
    source.classList.add('button', 'secondary');
    actions.append(saveButton(state, vacancy), source);
    vacancyDialogContent.append(actions);
    vacancyDialog.showModal();
  }

  function result(state, entry) {
    const { vacancy, score } = entry;
    const article = element('article', 'ozon-result');
    const top = element('div', 'ozon-result-top');
    top.append(element('h5', '', vacancy.title));
    top.append(element('span', `ozon-score is-${score.status}`, `${score.percent ?? '—'}% · ${labels[score.status]}`));
    article.append(top);
    article.append(element('p', 'ozon-result-summary', [vacancy.city, experience[vacancy.experience], vacancy.employment].filter(Boolean).join(' · ')));
    article.append(vacancyMeta(vacancy));
    const reasons = element('details', 'ozon-score-details');
    reasons.append(element('summary', '', 'Почему такая оценка'));
    const list = element('ul');
    for (const check of score.checks) list.append(element('li', `is-${check.state}`, `${check.label}: ${fieldLabels[check.state]}. ${check.reason}`));
    reasons.append(list);
    for (const note of score.notes) reasons.append(element('p', 'ozon-result-note', note));
    article.append(reasons);
    if (vacancy.detailError) article.append(element('p', 'ozon-error', vacancy.detailError));
    const actions = element('div', 'ozon-actions');
    actions.append(button('Описание вакансии', () => showDescription(state, vacancy, score)),
      saveButton(state, vacancy), sourceLink(vacancy), button('Удалить из списка', () => {
        state.hiddenIds.add(vacancy.id);
        update(state);
        const host = [...document.querySelectorAll('[data-ozon-search]')]
          .find(item => item.dataset.ozonSearch === state.id);
        host?.querySelector('.ozon-hidden-controls button')?.focus();
      }));
    article.append(actions);
    return article;
  }

  function content(state) {
    const nodes = [element('h4', '', 'Подбор вакансий Ozon')];
    const local = location.protocol === 'http:' || location.protocol === 'https:';
    const intro = element('p', 'ozon-help', 'Загрузим вакансии по должности с карьерного сайта Ozon и сравним с условиями этой карточки.');
    nodes.push(intro);
    const controls = element('div', 'ozon-actions');
    const start = button(state.meta ? 'Обновить вакансии' : 'Найти вакансии Ozon', () => load(state), false);
    start.disabled = !local || state.loading;
    controls.append(start);
    if (state.loading) controls.append(button('Остановить', () => stop(state)));
    nodes.push(controls);
    if (!local) nodes.push(element('p', 'ozon-help', 'Для автоматической загрузки откройте приложение по локальному адресу из инструкции запуска.'));
    const status = element('p', 'ozon-load-status'); status.setAttribute('role', 'status');
    if (state.loading) status.textContent = state.batchSize ? `Проверяем вакансии: ${state.completed} из ${state.batchSize}…` : 'Запрашиваем вакансии Ozon…';
    else if (state.stopped) status.textContent = 'Загрузка остановлена. Уже полученные данные показаны ниже.';
    if (status.textContent) nodes.push(status);
    if (state.error) { const error = element('p', 'ozon-error', state.error); error.setAttribute('role', 'alert'); nodes.push(error); }
    if (!state.meta) return nodes;

    const ranked = VacancyScoring.rank(state.search, [...state.items.values()])
      .filter(item => !state.hiddenIds.has(item.vacancy.id));
    const closed = ranked.filter(item => item.score.status === 'closed').length;
    const mismatched = ranked.filter(item => item.score.status === 'mismatch').length;
    const visible = ranked.filter(item => item.score.status !== 'closed' && (state.showMismatches || item.score.status !== 'mismatch'));
    const time = new Date(state.fetchedAt).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    nodes.push(element('p', 'ozon-help', `Загружено ${state.items.size} из ${state.meta.totalItems} по должности. Данные: ${time}. Оценка рассчитана по загруженным вакансиям.${closed ? ` Закрытых: ${closed}.` : ''}`));
    nodes.push(element('p', 'ozon-help', 'Процент — подтверждённые совпадения с фильтрами. Неизвестные данные не считаются совпадением. Оценка не означает вероятность найма.'));
    if (state.hiddenIds.size) {
      const hidden = element('div', 'ozon-hidden-controls');
      hidden.append(element('span', '', `Убрано из списка: ${state.hiddenIds.size}`),
        button('Вернуть скрытые', () => { state.hiddenIds.clear(); update(state); }));
      nodes.push(hidden);
    }
    const toggle = element('label', 'ozon-toggle');
    const checkbox = element('input'); checkbox.type = 'checkbox'; checkbox.checked = state.showMismatches;
    checkbox.addEventListener('change', () => { state.showMismatches = checkbox.checked; state.visible = 5; update(state); });
    toggle.append(checkbox, element('span', '', `Показать несовпадения (${mismatched})`)); nodes.push(toggle);
    if (!visible.length && !state.loading) nodes.push(element('p', 'ozon-empty', state.meta.totalItems === 0 ? 'Ozon не нашёл вакансий по этой должности. Измените название в карточке.' :
      state.hiddenIds.size && ranked.length === 0 ? 'Все загруженные вакансии убраны из списка. Верните скрытые или обновите поиск.' :
        'Среди загруженных вакансий нет совпадений. Посмотрите причины несовпадений или загрузите следующую страницу.'));
    for (const item of visible.slice(0, state.visible)) nodes.push(result(state, item));
    const more = element('div', 'ozon-actions');
    if (visible.length > state.visible) more.append(button(`Показать ещё (${visible.length - state.visible})`, () => { state.visible += 5; update(state); }));
    if (state.page < state.meta.totalPages) {
      const next = button('Загрузить ещё 20 с Ozon', () => load(state, true)); next.disabled = state.loading; more.append(next);
    }
    if ([...state.items.values()].some(item => item.detailError)) {
      const retry = button('Повторить незагруженные', () => load(state, false, true)); retry.disabled = state.loading; more.append(retry);
    }
    if (more.childNodes.length) nodes.push(more);
    return nodes;
  }

  function render(search, onSave) {
    let state = states.get(search.id);
    if (!state || state.query !== search.position) {
      if (state) { state.controller?.abort(); state.generation++; }
      state = { id: search.id, query: search.position, items: new Map(), hiddenIds: new Set(), meta: null, generation: 0, page: 0,
        loading: false, error: '', visible: 5, showMismatches: false };
      states.set(search.id, state);
    }
    state.search = search; state.onSave = onSave;
    const host = element('section', 'ozon-search'); host.dataset.ozonSearch = search.id;
    host.append(...content(state));
    return host;
  }
  function prune(ids) {
    for (const [id, state] of states) if (!ids.includes(id)) { state.controller?.abort(); state.generation++; states.delete(id); }
  }
  return { render, prune };
})();
