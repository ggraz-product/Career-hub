const searchStorageKey = 'career-hub-searches-v1';
const maxSearches = 5;
const maxVacanciesPerSearch = 20;
const experienceLabels = {
  any: 'Любой опыт', none: 'Нет опыта', '1-3': 'От 1 до 3 лет',
  '3-6': 'От 3 до 6 лет', '6+': 'Более 6 лет'
};
const employmentLabels = {
  any: 'Любое', contract: 'Трудовой договор',
  civil: 'ГПХ', 'part-time': 'Совместительство'
};

const searchDialog = document.getElementById('search-dialog');
const searchForm = document.getElementById('search-form');
const searchGrid = document.getElementById('saved-searches');
const favoritesGrid = document.getElementById('favorites-groups');
const favoriteForm = document.getElementById('favorite-add-form');
const keywordInput = document.getElementById('search-keyword');
const keywordList = document.getElementById('keyword-list');
const deleteSearchDialog = document.getElementById('delete-search-dialog');
const deleteFavoriteDialog = document.getElementById('delete-favorite-dialog');
const searchNumber = new Intl.NumberFormat('ru-RU');
const vacancyPreviews = new Map();
const openDescriptions = new Set();
let searches = loadSearches();
let keywords = [];
let editingId = null;
let deletingId = null;
let deletingFavoriteKey = null;

function safeText(value, limit) {
  return typeof value === 'string' ? value.trim().slice(0, limit) : '';
}

function normalizeSearch(item) {
  if (!item || typeof item !== 'object') return null;
  const id = safeText(item.id, 100);
  const position = safeText(item.position, 80);
  if (!id || !position) return null;
  const uniqueKeywords = [...new Set((Array.isArray(item.keywords) ? item.keywords : [])
    .map(value => safeText(value, 60)).filter(Boolean))].slice(0, 10);
  const vacancies = [];
  for (const saved of Array.isArray(item.vacancies) ? item.vacancies : []) {
    const ref = VacancySources.resolve(typeof saved?.url === 'string' ? saved.url : '');
    if (ref && !vacancies.some(vacancy => vacancy.sourceId === ref.sourceId && vacancy.id === ref.id)) {
      vacancies.push({ ...ref, status: FavoritesModel.normalizeStatus(saved.status) });
    }
    if (vacancies.length >= maxVacanciesPerSearch) break;
  }
  const amount = Number(item.minSalary);
  return {
    id, position, keywords: uniqueKeywords, vacancies,
    experience: experienceLabels[item.experience] ? item.experience : 'any',
    city: safeText(item.city, 60),
    salaryOnly: item.salaryOnly === true,
    minSalary: item.minSalary !== null && item.minSalary !== '' && Number.isInteger(amount) && amount >= 0 && amount <= 100000000 ? amount : null,
    employment: employmentLabels[item.employment] ? item.employment : 'any'
  };
}

function loadSearches() {
  try {
    const saved = JSON.parse(localStorage.getItem(searchStorageKey) || '[]');
    return Array.isArray(saved) ? saved.map(normalizeSearch).filter(Boolean).slice(0, maxSearches) : [];
  } catch {
    return [];
  }
}

function saveSearches(next) {
  try {
    localStorage.setItem(searchStorageKey, JSON.stringify(next));
    searches = next;
    renderSearches();
    return true;
  } catch {
    return false;
  }
}

function detailRow(label, value) {
  const row = document.createElement('div');
  const term = document.createElement('dt');
  const description = document.createElement('dd');
  term.textContent = label;
  if (!VacancyChips.fill(description, label, value)) description.textContent = value;
  row.append(term, description);
  return row;
}

function vacancyKey(ref) {
  return `${ref.sourceId}:${ref.id}`;
}

function renderVacancyItem(ref, searchNames) {
  const key = vacancyKey(ref);
  const preview = vacancyPreviews.get(key);
  const item = document.createElement('article');
  item.className = 'saved-vacancy';
  item.dataset.vacancyKey = key;

  const top = document.createElement('div');
  top.className = 'saved-vacancy-top';
  const title = document.createElement('h3');
  title.textContent = preview?.status === 'ready' ? preview.data.title : `Вакансия ${VacancySources.sourceName(ref.sourceId)} №${ref.id}`;
  const actions = document.createElement('div');
  actions.className = 'saved-vacancy-actions';
  const refresh = document.createElement('button');
  refresh.className = 'vacancy-action';
  refresh.type = 'button';
  refresh.dataset.loadVacancy = key;
  refresh.textContent = preview?.status === 'ready' ? 'Обновить' : 'Показать данные';
  refresh.disabled = preview?.status === 'loading';
  const remove = document.createElement('button');
  remove.className = 'vacancy-action';
  remove.type = 'button';
  remove.dataset.removeVacancy = key;
  remove.textContent = 'Удалить из Избранного';
  remove.setAttribute('aria-label', `Удалить вакансию №${ref.id} из Избранного и всех поисков`);
  actions.append(refresh);
  actions.append(remove);
  top.append(title, actions);
  item.append(top);

  const context = document.createElement('p');
  context.className = 'favorite-search-context';
  context.textContent = `Поиск: ${searchNames.join(', ')}`;
  item.append(context);
  const statusLabel = document.createElement('label');
  statusLabel.className = 'favorite-status-label';
  const statusText = document.createElement('span');
  statusText.textContent = 'Статус отклика';
  const select = document.createElement('select');
  select.dataset.favoriteStatus = key;
  select.setAttribute('aria-label', `Статус вакансии «${title.textContent}»`);
  for (const status of FavoritesModel.statuses) {
    const option = document.createElement('option');
    option.value = status.id;
    option.textContent = status.label;
    select.append(option);
  }
  select.value = FavoritesModel.normalizeStatus(ref.status);
  statusLabel.append(statusText, select);
  item.append(statusLabel);

  if (preview?.status === 'loading' || preview?.status === 'error' || !preview) {
    const status = document.createElement('p');
    status.className = `saved-vacancy-status${preview?.status === 'error' ? ' is-error' : ''}`;
    status.setAttribute('role', 'status');
    status.textContent = preview?.status === 'loading' ? `Загружаем данные ${VacancySources.sourceName(ref.sourceId)}…` :
      preview?.status === 'error' ? preview.message : 'Ссылка сохранена. Данные можно загрузить по нажатию.';
    item.append(status);
  }

  if (preview?.status === 'ready') {
    const data = preview.data;
    const meta = document.createElement('dl');
    meta.className = 'saved-vacancy-meta';
    for (const [label, value] of [
      ['Компания', data.employer], ['Зарплата', data.salary || 'Не указана'], ['Город', data.area],
      ['Опыт', data.experience], ['Занятость', data.employment], ['График', data.schedule], ...Object.entries(data.metadata || {})
    ]) if (value && (!(label === 'Особенности' || label === 'Теги') || (Array.isArray(value) ? value.length > 0 : Boolean(value)))) meta.append(detailRow(label, value));
    item.append(meta);
    if (data.archived) {
      const archived = document.createElement('p');
      archived.className = 'saved-vacancy-status is-error';
      archived.textContent = 'Вакансия закрыта или скрыта на сайте источника.';
      item.append(archived);
    }
    if (data.description) {
      const description = document.createElement('details');
      description.className = 'saved-vacancy-description';
      description.open = openDescriptions.has(key);
      const summary = document.createElement('summary');
      summary.textContent = 'Описание вакансии';
      const body = document.createElement('p');
      body.textContent = data.description;
      description.append(summary, body);
      item.append(description);
    }
  }

  const source = document.createElement('a');
  source.className = 'saved-vacancy-link';
  source.href = ref.url;
  source.target = '_blank';
  source.rel = 'noopener noreferrer';
  source.textContent = `Открыть на ${VacancySources.sourceName(ref.sourceId)}`;
  source.setAttribute('aria-label', `Открыть вакансию на ${VacancySources.sourceName(ref.sourceId)} в новой вкладке`);
  item.append(source);
  return item;
}

function refreshVacancyItems(ref) {
  const key = vacancyKey(ref);
  const entry = FavoritesModel.collect(searches).find(item => vacancyKey(item.ref) === key);
  if (!entry) return;
  favoritesGrid.querySelectorAll('[data-vacancy-key]').forEach(item => {
    if (item.dataset.vacancyKey === key) item.replaceWith(renderVacancyItem(entry.ref, entry.searchNames));
  });
}

function renderFavorites() {
  const entries = FavoritesModel.collect(searches);
  const searchSelect = favoriteForm.elements.searchId;
  const selectedSearch = searchSelect.value;
  searchSelect.replaceChildren();
  for (const search of searches) {
    const option = document.createElement('option');
    option.value = search.id;
    option.textContent = search.position;
    searchSelect.append(option);
  }
  if (searches.some(search => search.id === selectedSearch)) searchSelect.value = selectedSearch;
  const noSearches = searches.length === 0;
  searchSelect.disabled = noSearches;
  favoriteForm.elements.vacancyUrl.disabled = noSearches;
  favoriteForm.querySelector('button').disabled = noSearches;
  document.getElementById('favorite-search-hint').hidden = !noSearches;
  document.getElementById('favorites-empty').hidden = entries.length > 0;
  document.getElementById('favorites-count').textContent = String(entries.length);
  document.getElementById('favorites-nav-count').textContent = String(entries.length);
  favoritesGrid.replaceChildren();
  for (const status of FavoritesModel.statuses) {
    const matching = entries.filter(entry => FavoritesModel.normalizeStatus(entry.ref.status) === status.id);
    if (!matching.length) continue;
    const group = document.createElement('section');
    group.className = 'favorite-group';
    group.dataset.status = status.id;
    const heading = document.createElement('h2');
    heading.textContent = status.label;
    const count = document.createElement('span');
    count.className = 'favorite-group-count';
    count.textContent = String(matching.length);
    const header = document.createElement('div');
    header.className = 'favorite-group-heading';
    header.append(heading, count);
    const list = document.createElement('div');
    list.className = 'favorite-list';
    for (const entry of matching) list.append(renderVacancyItem(entry.ref, entry.searchNames));
    group.append(header, list);
    favoritesGrid.append(group);
  }
}

async function loadVacancy(ref) {
  const key = vacancyKey(ref);
  if (vacancyPreviews.get(key)?.status === 'loading') return;
  vacancyPreviews.set(key, { status: 'loading' });
  refreshVacancyItems(ref);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const data = await VacancySources.load(ref, controller.signal);
    vacancyPreviews.set(key, { status: 'ready', data });
    openDescriptions.add(key);
  } catch (error) {
    const message = error.name === 'AbortError' ? 'Время ожидания истекло. Повторите загрузку.' :
      error instanceof TypeError ? 'Не удалось связаться с источником. Проверьте сеть и запуск приложения.' :
      error instanceof SyntaxError ? 'Источник вернул неожиданный ответ. Повторите позже.' :
      error.message || 'Не удалось загрузить вакансию. Повторите позже.';
    vacancyPreviews.set(key, { status: 'error', message });
  } finally {
    clearTimeout(timeout);
    refreshVacancyItems(ref);
  }
}

function renderSearches() {
  OzonSearch.prune(searches.map(search => search.id));
  searchGrid.replaceChildren();
  for (const search of searches) {
    const card = document.createElement('article');
    card.className = 'search-card saved-search-card';
    card.dataset.searchId = search.id;
    card.innerHTML = `<div class="search-card-top"><div class="search-icon"><svg class="icon" aria-hidden="true"><use href="#i-search"/></svg></div><div class="card-actions"><span class="status">Сохранённый поиск</span><button class="icon-button" type="button" data-edit-search title="Изменить поиск"><svg class="icon" aria-hidden="true"><use href="#i-edit"/></svg></button><button class="icon-button" type="button" data-delete-search title="Удалить поиск"><svg class="icon" aria-hidden="true"><use href="#i-close"/></svg></button></div></div><h3></h3><dl class="search-details"></dl><div class="search-source-links"></div><section class="vacancy-collection"><div class="vacancy-collection-heading"><h4>Избранные вакансии</h4><span class="vacancy-count"></span></div><p class="search-vacancy-note">Сохранённые вакансии и статусы откликов находятся в Избранном.</p><button class="button secondary" type="button" data-open-favorites>Открыть Избранное</button></section>`;
    card.querySelector('h3').textContent = search.position;
    card.querySelector('[data-edit-search]').setAttribute('aria-label', `Изменить поиск «${search.position}»`);
    card.querySelector('[data-delete-search]').setAttribute('aria-label', `Удалить поиск «${search.position}»`);
    const salaryParts = [];
    if (search.minSalary !== null) salaryParts.push(`от ${searchNumber.format(search.minSalary)} ₽`);
    if (search.salaryOnly) salaryParts.push('только с указанным доходом');
    const details = card.querySelector('.search-details');
    details.append(
      detailRow('Ключевые слова', search.keywords.length ? search.keywords.join(', ') : 'Не указаны'),
      detailRow('Опыт', experienceLabels[search.experience]),
      detailRow('Город', search.city || 'Любой'),
      detailRow('Доход', salaryParts.join(' · ') || 'Любой'),
      detailRow('Оформление', employmentLabels[search.employment])
    );
    const sourceLinks = card.querySelector('.search-source-links');
    for (const source of CareerSearchSources.list()) {
      const { url, unsupported } = CareerSearchSources.build(source.id, search);
      const link = document.createElement('a');
      link.className = 'button secondary search-source-link';
      link.href = url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = `Открыть поиск на ${source.name}`;
      link.setAttribute('aria-label', `Открыть поиск на ${source.name} в новой вкладке`);
      const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
      icon.setAttribute('class', 'icon');
      icon.setAttribute('aria-hidden', 'true');
      use.setAttribute('href', '#i-up-right');
      icon.append(use);
      link.append(icon);
      sourceLinks.append(link);
      if (unsupported.length) {
        const note = document.createElement('p');
        note.className = 'search-source-note';
        note.textContent = `На ${source.name} не передаются: ${unsupported.join(', ')}. Уточните их на сайте.`;
        sourceLinks.append(note);
      }
    }
    sourceLinks.after(OzonSearch.render(search, vacancy => saveFoundOzon(search.id, vacancy)));
    card.querySelector('.vacancy-count').textContent = `${search.vacancies.length} / ${maxVacanciesPerSearch}`;
    searchGrid.append(card);
  }
  document.getElementById('search-empty').hidden = searches.length > 0;
  document.getElementById('search-count').textContent = `${String(searches.length).padStart(2, '0')} / 05`;
  document.getElementById('jobs-nav-count').textContent = String(searches.length);
  document.querySelectorAll('[data-new-search]').forEach(button => {
    button.disabled = searches.length >= maxSearches;
    button.title = button.disabled ? 'Можно сохранить не больше пяти поисков' : '';
  });
  renderFavorites();
}

function clearErrors() {
  for (const id of ['position-error', 'keyword-error', 'salary-error']) document.getElementById(id).textContent = '';
  for (const id of ['search-position', 'search-keyword', 'search-salary']) document.getElementById(id).removeAttribute('aria-invalid');
  const error = document.getElementById('search-form-error');
  error.textContent = '';
  error.hidden = true;
}

function fieldError(inputId, errorId, message) {
  document.getElementById(inputId).setAttribute('aria-invalid', 'true');
  document.getElementById(errorId).textContent = message;
  document.getElementById(inputId).focus();
}

function formError(message) {
  const error = document.getElementById('search-form-error');
  error.textContent = message;
  error.hidden = false;
}

function renderKeywords() {
  keywordList.replaceChildren();
  keywords.forEach((value, index) => {
    const chip = document.createElement('span');
    chip.className = 'keyword-chip';
    const label = document.createElement('span');
    label.textContent = value;
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.dataset.keywordIndex = String(index);
    remove.setAttribute('aria-label', `Убрать ключевое слово «${value}»`);
    remove.textContent = '×';
    chip.append(label, remove);
    keywordList.append(chip);
  });
}

function addKeyword() {
  const value = safeText(keywordInput.value, 60);
  document.getElementById('keyword-error').textContent = '';
  keywordInput.removeAttribute('aria-invalid');
  if (!value) {
    fieldError('search-keyword', 'keyword-error', 'Введите слово или фразу.');
    return false;
  }
  if (keywords.length >= 10) {
    fieldError('search-keyword', 'keyword-error', 'Можно добавить не больше 10 ключевых слов.');
    return false;
  }
  if (keywords.some(keyword => keyword.toLocaleLowerCase('ru-RU') === value.toLocaleLowerCase('ru-RU'))) {
    fieldError('search-keyword', 'keyword-error', 'Это слово уже добавлено.');
    return false;
  }
  keywords.push(value);
  keywordInput.value = '';
  renderKeywords();
  keywordInput.focus();
  return true;
}

function openSearch(search = null) {
  if (!search && searches.length >= maxSearches) return;
  searchForm.reset();
  clearErrors();
  editingId = search?.id || null;
  keywords = search ? [...search.keywords] : [];
  renderKeywords();
  document.getElementById('search-dialog-title').textContent = search ? 'Изменить поиск' : 'Новый поиск';
  document.getElementById('save-search').textContent = search ? 'Сохранить изменения' : 'Сохранить поиск';
  if (search) {
    searchForm.elements.position.value = search.position;
    searchForm.elements.experience.value = search.experience;
    searchForm.elements.city.value = search.city;
    searchForm.elements.salary.value = search.minSalary ?? '';
    searchForm.elements.employment.value = search.employment;
    searchForm.elements.salaryOnly.checked = search.salaryOnly;
  }
  searchDialog.showModal();
  searchForm.elements.position.focus();
}

document.querySelectorAll('[data-new-search]').forEach(button => button.addEventListener('click', () => openSearch()));
document.getElementById('close-search-dialog').addEventListener('click', () => searchDialog.close());
document.getElementById('cancel-search').addEventListener('click', () => searchDialog.close());
searchDialog.addEventListener('click', event => { if (event.target === searchDialog) searchDialog.close(); });
document.getElementById('add-keyword').addEventListener('click', addKeyword);
keywordInput.addEventListener('keydown', event => {
  if (event.key === 'Enter') { event.preventDefault(); addKeyword(); }
});
keywordList.addEventListener('click', event => {
  const button = event.target.closest('[data-keyword-index]');
  if (!button) return;
  keywords.splice(Number(button.dataset.keywordIndex), 1);
  renderKeywords();
  keywordInput.focus();
});

searchForm.addEventListener('submit', event => {
  event.preventDefault();
  clearErrors();
  if (keywordInput.value.trim() && !addKeyword()) return;
  const position = safeText(searchForm.elements.position.value, 80);
  if (!position) {
    fieldError('search-position', 'position-error', 'Укажите должность для поиска.');
    return;
  }
  const salaryValue = searchForm.elements.salary.value;
  const minSalary = salaryValue === '' ? null : Number(salaryValue);
  if (minSalary !== null && (!Number.isInteger(minSalary) || minSalary < 0 || minSalary > 100000000)) {
    fieldError('search-salary', 'salary-error', 'Введите сумму от 0 до 100 000 000 ₽.');
    return;
  }
  if (!editingId && searches.length >= maxSearches) {
    formError('Можно сохранить не больше пяти поисков.');
    return;
  }
  const id = editingId || (globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`);
  const existing = searches.find(search => search.id === editingId);
  const nextSearch = {
    id, position, keywords: [...keywords], experience: searchForm.elements.experience.value,
    city: safeText(searchForm.elements.city.value, 60), minSalary,
    salaryOnly: searchForm.elements.salaryOnly.checked,
    employment: searchForm.elements.employment.value,
    vacancies: existing?.vacancies || []
  };
  const next = editingId ? searches.map(search => search.id === editingId ? nextSearch : search) : [nextSearch, ...searches];
  if (!saveSearches(next)) {
    formError('Не удалось сохранить поиск в этом браузере. Проверьте доступность локального хранилища и повторите попытку.');
    return;
  }
  searchDialog.close();
  showToast(editingId ? 'Поиск обновлён' : 'Поиск сохранён');
  document.getElementById('search-list').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
});

favoriteForm.addEventListener('submit', event => {
  event.preventDefault();
  const search = searches.find(item => item.id === favoriteForm.elements.searchId.value);
  if (!search) return;
  const input = favoriteForm.elements.vacancyUrl;
  const error = document.getElementById('favorite-add-error');
  error.textContent = '';
  input.removeAttribute('aria-invalid');
  const ref = VacancySources.resolve(input.value);
  if (!ref) {
    error.textContent = 'Вставьте ссылку на отдельную вакансию hh.ru или career.ozon.ru.';
    input.setAttribute('aria-invalid', 'true');
    input.focus();
    return;
  }
  if (search.vacancies.some(vacancy => vacancyKey(vacancy) === vacancyKey(ref))) {
    error.textContent = 'Эта вакансия уже сохранена в выбранном поиске.';
    input.setAttribute('aria-invalid', 'true');
    input.focus();
    return;
  }
  if (search.vacancies.length >= maxVacanciesPerSearch) {
    error.textContent = `В одной карточке можно сохранить не больше ${maxVacanciesPerSearch} вакансий.`;
    return;
  }
  ref.status = FavoritesModel.statusOf(searches, vacancyKey(ref));
  const next = searches.map(item => item.id === search.id ? { ...item, vacancies: [ref, ...item.vacancies] } : item);
  if (!saveSearches(next)) {
    error.textContent = 'Не удалось сохранить ссылку в этом браузере.';
    return;
  }
  loadVacancy(ref);
  showToast('Вакансия добавлена в Избранное');
});
favoriteForm.elements.vacancyUrl.addEventListener('input', () => {
  document.getElementById('favorite-add-error').textContent = '';
  favoriteForm.elements.vacancyUrl.removeAttribute('aria-invalid');
});

searchGrid.addEventListener('click', event => {
  const card = event.target.closest('[data-search-id]');
  if (!card) return;
  const search = searches.find(item => item.id === card.dataset.searchId);
  if (!search) return;
  if (event.target.closest('[data-open-favorites]')) showPage('favorites');
  if (event.target.closest('[data-edit-search]')) openSearch(search);
  if (event.target.closest('[data-delete-search]')) {
    deletingId = search.id;
    document.getElementById('delete-search-message').textContent = `Поиск «${search.position}» и сохранённые только в нём вакансии будут удалены из этого браузера.`;
    deleteSearchDialog.showModal();
  }
});

favoritesGrid.addEventListener('click', event => {
  const card = event.target.closest('[data-vacancy-key]');
  if (!card) return;
  const entry = FavoritesModel.collect(searches).find(item => vacancyKey(item.ref) === card.dataset.vacancyKey);
  if (!entry) return;
  if (event.target.closest('[data-load-vacancy]')) loadVacancy(entry.ref);
  if (event.target.closest('[data-remove-vacancy]')) {
    deletingFavoriteKey = card.dataset.vacancyKey;
    document.getElementById('delete-favorite-message').textContent = `«${card.querySelector('h3').textContent}» будет удалена из Избранного и всех сохранённых поисков.`;
    deleteFavoriteDialog.showModal();
  }
});

favoritesGrid.addEventListener('change', event => {
  const select = event.target.closest('[data-favorite-status]');
  if (!select) return;
  const next = FavoritesModel.setStatus(searches, select.dataset.favoriteStatus, select.value);
  if (!next || !saveSearches(next)) {
    select.value = FavoritesModel.statusOf(searches, select.dataset.favoriteStatus);
    showToast('Не удалось сохранить статус');
    return;
  }
  const updated = [...favoritesGrid.querySelectorAll('[data-favorite-status]')]
    .find(item => item.dataset.favoriteStatus === select.dataset.favoriteStatus);
  updated?.focus();
  showToast('Статус вакансии обновлён');
});

document.getElementById('cancel-delete-favorite').addEventListener('click', () => deleteFavoriteDialog.close());
deleteFavoriteDialog.addEventListener('click', event => { if (event.target === deleteFavoriteDialog) deleteFavoriteDialog.close(); });
document.getElementById('confirm-delete-favorite').addEventListener('click', () => {
  if (!deletingFavoriteKey) return;
  if (!saveSearches(FavoritesModel.remove(searches, deletingFavoriteKey))) {
    showToast('Не удалось удалить вакансию из хранилища браузера');
    return;
  }
  vacancyPreviews.delete(deletingFavoriteKey);
  openDescriptions.delete(deletingFavoriteKey);
  deletingFavoriteKey = null;
  deleteFavoriteDialog.close();
  showToast('Вакансия удалена из Избранного');
});
document.getElementById('cancel-delete-search').addEventListener('click', () => deleteSearchDialog.close());
deleteSearchDialog.addEventListener('click', event => { if (event.target === deleteSearchDialog) deleteSearchDialog.close(); });
document.getElementById('confirm-delete-search').addEventListener('click', () => {
  if (!deletingId) return;
  if (!saveSearches(searches.filter(search => search.id !== deletingId))) {
    deleteSearchDialog.close();
    showToast('Не удалось удалить поиск из хранилища браузера');
    return;
  }
  deletingId = null;
  deleteSearchDialog.close();
  showToast('Поиск удалён');
});

renderSearches();

function saveFoundOzon(searchId, vacancy) {
  const search = searches.find(item => item.id === searchId);
  const ref = VacancySources.resolve(vacancy.url);
  if (!search || !ref || search.vacancies.length >= maxVacanciesPerSearch) return;
  if (search.vacancies.some(item => vacancyKey(item) === vacancyKey(ref))) return;
  ref.status = FavoritesModel.statusOf(searches, vacancyKey(ref));
  vacancyPreviews.set(vacancyKey(ref), { status: 'ready', data: VacancySources.fromOzon(vacancy) });
  const next = searches.map(item => item.id === searchId ? { ...item, vacancies: [ref, ...item.vacancies] } : item);
  showToast(saveSearches(next) ? 'Вакансия сохранена' : 'Не удалось сохранить ссылку в этом браузере');
}
