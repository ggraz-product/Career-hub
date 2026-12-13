const pageNames = { collection: 'Коллекция CV', resumes: 'Мои CV', jobs: 'Поиск вакансий', interviews: 'Опыт собеседований' };
const navButtons = document.querySelectorAll('[data-page]');
const pages = document.querySelectorAll('.page');
const dialog = document.getElementById('preview-dialog');
const dialogContent = document.getElementById('dialog-content');
const toast = document.getElementById('toast');
let toastTimer;

function showPage(name) {
  if (!pageNames[name]) return;
  pages.forEach(page => { const active = page.id === `page-${name}`; page.hidden = !active; page.classList.toggle('is-visible', active); });
  navButtons.forEach(button => { const active = button.dataset.page === name; button.classList.toggle('is-active', active); if (active) button.setAttribute('aria-current', 'page'); else button.removeAttribute('aria-current'); });
  document.getElementById('breadcrumb').textContent = pageNames[name];
  history.replaceState(null, '', `#${name}`);
  window.scrollTo({ top: 0, behavior: 'auto' });
  document.getElementById('main').focus({ preventScroll: true });
}
navButtons.forEach(button => button.addEventListener('click', () => showPage(button.dataset.page)));
const initialPage = location.hash.slice(1);
if (pageNames[initialPage] && initialPage !== 'jobs') showPage(initialPage);
window.addEventListener('hashchange', () => { const name = location.hash.slice(1); if (pageNames[name]) showPage(name); });

const previews = {
  'search-preview': `<h2 id="dialog-title">Новый поиск</h2><p>Так будет выглядеть настройка направления поиска. В готовом продукте можно будет сохранить до пяти подборок.</p><div class="preview-fields"><div class="preview-field"><strong>КЛЮЧЕВЫЕ СЛОВА · ДО 10</strong><span>Продуктовый дизайн, UX/UI</span></div><div class="preview-field"><strong>ДОЛЖНОСТЬ И ОПЫТ</strong><span>Дизайнер · от 3 до 6 лет</span></div><div class="preview-field"><strong>ГОРОД И ДОХОД</strong><span>Москва · от 180 000 ₽</span></div><div class="preview-field"><strong>ОФОРМЛЕНИЕ</strong><span>Трудовой договор</span></div></div><p class="dialog-note">Это только визуальный пример. Поиск по внешним сайтам не подключён.</p>`,
  'resume-preview': `<h2 id="dialog-title">Новое резюме</h2><p>В этом разделе появится добавление PDF-резюме для разных карьерных целей.</p><div class="preview-fields"><div class="preview-field"><strong>ФАЙЛ</strong><span>Резюме в формате PDF</span></div><div class="preview-field"><strong>ЖЕЛАЕМАЯ ДОЛЖНОСТЬ</strong><span>Например, продуктовый дизайнер</span></div><div class="preview-field"><strong>ЖЕЛАЕМЫЙ УРОВЕНЬ</strong><span>Например, мидл</span></div></div><p class="dialog-note">В макете файлы не загружаются и не хранятся.</p>`,
  'share-preview': `<h2 id="dialog-title">Поделиться резюме</h2><p>В готовом продукте здесь можно будет отправить выбранное резюме файлом.</p><p class="dialog-note">В демонстрационном макете отправка файлов не работает.</p>`,
  'interview-preview': `<h2 id="dialog-title">Новый опыт</h2><p>После собеседования можно будет сохранить заметку и вернуться к ней перед следующим разговором.</p><div class="preview-fields"><div class="preview-field"><strong>ДОЛЖНОСТЬ И УРОВЕНЬ</strong><span>Продуктовый дизайнер · мидл</span></div><div class="preview-field"><strong>ВОПРОС</strong><span>Что вас спросили?</span></div><div class="preview-field"><strong>МОЙ ОТВЕТ → УЛУЧШЕНИЕ</strong><span>Как ответили и что стоит изменить</span></div></div><p class="dialog-note">Заметки здесь показаны как пример.</p>`,
  'interview-detail-1': `<h2 id="dialog-title">Дизайнерские решения</h2><p><strong>Вопрос:</strong> Как вы принимаете дизайнерские решения?</p><p><strong>Мой ответ:</strong> Я опираюсь на исследование пользователей, цели продукта и ограничения команды.</p><p><strong>Улучшение ответа:</strong> Добавить конкретный пример, результат и объяснить, какой компромисс пришлось выбрать.</p>`,
  'interview-detail-2': `<h2 id="dialog-title">Выбор метода исследования</h2><p><strong>Вопрос:</strong> Как вы выбираете метод исследования?</p><p><strong>Мой ответ:</strong> Начинаю с того, на какой вопрос команде нужен ответ, затем учитываю сроки и доступ к участникам.</p><p><strong>Улучшение ответа:</strong> Привести пример: задача, выбранный метод и решение, которое удалось принять.</p>`
};
document.querySelectorAll('[data-open]').forEach(button => button.addEventListener('click', () => { dialogContent.innerHTML = previews[button.dataset.open]; dialog.showModal(); }));
document.getElementById('close-dialog').addEventListener('click', () => dialog.close());
document.getElementById('dialog-done').addEventListener('click', () => dialog.close());
dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });

function showToast(message) { toast.textContent = message; toast.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => toast.classList.remove('show'), 2800); }
document.querySelectorAll('.expand-vacancies').forEach(button => button.addEventListener('click', () => { const card = button.closest('.search-card'); const expanded = button.getAttribute('aria-expanded') !== 'true'; card.querySelectorAll('.extra-vacancy').forEach(item => { if (!item.dataset.removed) item.hidden = !expanded; }); button.setAttribute('aria-expanded', String(expanded)); button.firstChild.textContent = expanded ? 'Свернуть список ' : 'Смотреть все вакансии '; }));
document.querySelectorAll('.vacancy-remove').forEach(button => button.addEventListener('click', () => { const item = button.closest('.vacancy'); item.dataset.removed = 'true'; item.hidden = true; showToast('Вакансия скрыта в этом просмотре'); }));
document.querySelectorAll('[data-refresh]').forEach(button => button.addEventListener('click', () => showToast('Подборка показана на примере. Обновление будет доступно позже.')));
document.querySelectorAll('[data-scroll]').forEach(button => button.addEventListener('click', () => document.getElementById(button.dataset.scroll).scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })));
