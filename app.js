const pageNames = { resumes: 'Мои CV', jobs: 'Поиск вакансий', favorites: 'Избранные вакансии', interviews: 'Опыт собеседований' };
const navButtons = document.querySelectorAll('[data-page]');
const pages = document.querySelectorAll('.page');
const dialog = document.getElementById('preview-dialog');
const dialogContent = document.getElementById('dialog-content');
const stageDialog = document.getElementById('stage-dialog');
const resumeDialog = document.getElementById('resume-dialog');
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
document.querySelectorAll('[data-go-jobs]').forEach(button => button.addEventListener('click', () => showPage('jobs')));
const initialPage = location.hash.slice(1);
if (pageNames[initialPage] && initialPage !== 'jobs') showPage(initialPage);
window.addEventListener('hashchange', () => { const name = location.hash.slice(1); if (pageNames[name]) showPage(name); });

const previews = {
  'search-info': `<h2 id="dialog-title">Как работает поиск</h2><p>Сохраните до пяти наборов условий. Кнопка «Найти вакансии Ozon» загружает реальные вакансии по должности и сравнивает их с фильтрами карточки. Следующие страницы загружаются по нажатию.</p><p>Оценка показывает подтверждённые совпадения. Откройте «Почему такая оценка», чтобы проверить каждый фильтр. Неизвестные данные требуют уточнения; процент не означает вероятность найма.</p><p>Можно сохранять ссылки на hh.ru и Ozon и загружать данные отдельных вакансий. Для автоматической загрузки Ozon нужен запуск приложения по локальному адресу.</p><p class="dialog-note">Сохраняются только ссылки и условия поиска в этом браузере. Результаты Ozon обновляются по нажатию.</p>`,
  'resume-preview': `<h2 id="dialog-title">Новое резюме</h2><p>В этом разделе появится добавление PDF-резюме для разных карьерных целей.</p><div class="preview-fields"><div class="preview-field"><strong>ФАЙЛ</strong><span>Резюме в формате PDF</span></div><div class="preview-field"><strong>ЖЕЛАЕМАЯ ДОЛЖНОСТЬ</strong><span>Например, продуктовый дизайнер</span></div><div class="preview-field"><strong>ЖЕЛАЕМЫЙ УРОВЕНЬ</strong><span>Например, мидл</span></div></div><p class="dialog-note">В макете файлы не загружаются и не хранятся.</p>`,
  'share-preview': `<h2 id="dialog-title">Поделиться резюме</h2><p>В готовом продукте здесь можно будет отправить выбранное резюме файлом.</p><p class="dialog-note">В демонстрационном макете отправка файлов не работает.</p>`,
  'interview-preview': `<h2 id="dialog-title">Новый опыт</h2><p>После собеседования можно будет сохранить заметку и вернуться к ней перед следующим разговором.</p><div class="preview-fields"><div class="preview-field"><strong>ДОЛЖНОСТЬ И УРОВЕНЬ</strong><span>Продуктовый дизайнер · мидл</span></div><div class="preview-field"><strong>ПОСЛЕДНИЙ ЭТАП ОТБОРА</strong><span>Например, HR-интервью</span></div><div class="preview-field"><strong>ВОПРОС</strong><span>Что вас спросили?</span></div><div class="preview-field"><strong>МОЙ ОТВЕТ → УЛУЧШЕНИЕ</strong><span>Как ответили и что стоит изменить</span></div></div><p class="dialog-note">Советы ИИ станут доступны после заполнения вопроса и своего ответа. Заметки здесь показаны как пример.</p>`,
  'audio-preview': `<h2 id="dialog-title">Из аудио в заметку</h2><p>Так будет выглядеть загрузка записи собеседования и проверка результата перед сохранением.</p><div class="audio-upload-preview"><svg class="icon"><use href="#i-audio"/></svg><strong>Загрузить аудиофайл</strong><span>Выберите запись на устройстве. После расшифровки проверьте, где вопрос, а где ваш ответ.</span></div><div class="preview-step-label">ПРИМЕР РЕЗУЛЬТАТА · МОЖНО ИСПРАВИТЬ ПЕРЕД СОХРАНЕНИЕМ</div><div class="qa-pair-preview"><div><strong>ВОПРОС</strong><p>Как вы выбираете метод исследования?</p></div><div><strong>МОЙ ОТВЕТ</strong><p>Сначала определяю, на какой вопрос команде нужен ответ, затем учитываю сроки и доступ к участникам.</p></div></div><div class="assist-flow"><span>1. Загрузка</span><span>2. Расшифровка</span><span>3. Проверка и сохранение</span></div><p class="dialog-note">Демонстрационный сценарий: обработка аудиофайлов пока не подключена. Перед загрузкой записи в готовом продукте нужно убедиться, что её можно использовать.</p>`,
  'ai-advice-1': `<h2 id="dialog-title">Советы по ответу</h2><p>В готовом продукте советы появятся по нажатию кнопки, когда заполнены вопрос и ваш ответ.</p><div class="qa-pair-preview"><div><strong>ВОПРОС</strong><p>Как вы принимаете дизайнерские решения?</p></div><div><strong>МОЙ ОТВЕТ</strong><p>Я опираюсь на исследование пользователей, цели продукта и ограничения команды.</p></div></div><div class="advice-preview"><span class="section-kicker">ПРИМЕР СОВЕТА ИИ</span><h3>Добавьте конкретный случай</h3><p>Назовите задачу, данные, которые помогли принять решение, выбранный компромисс и результат. Так ответ покажет ваш способ работы на практике.</p></div><p class="dialog-note">Это пример интерфейса, а не результат обращения к ИИ. Совет можно будет принять, изменить или оставить свой вариант.</p>`,
  'ai-advice-2': `<h2 id="dialog-title">Советы по ответу</h2><p>В готовом продукте советы появятся по нажатию кнопки, когда заполнены вопрос и ваш ответ.</p><div class="qa-pair-preview"><div><strong>ВОПРОС</strong><p>Как вы выбираете метод исследования?</p></div><div><strong>МОЙ ОТВЕТ</strong><p>Начинаю с того, на какой вопрос команде нужен ответ, затем учитываю сроки и доступ к участникам.</p></div></div><div class="advice-preview"><span class="section-kicker">ПРИМЕР СОВЕТА ИИ</span><h3>Покажите ход выбора</h3><p>Добавьте пример проекта: цель исследования, почему выбранный метод подошёл лучше альтернатив и какое решение команда приняла по итогам.</p></div><p class="dialog-note">Это пример интерфейса, а не результат обращения к ИИ. Совет можно будет принять, изменить или оставить свой вариант.</p>`,
  'interview-detail-1': `<h2 id="dialog-title">Продуктовый дизайнер</h2><p><strong>Последний этап отбора:</strong> <span data-detail-stage></span></p><p><strong>Вопрос:</strong> Как вы принимаете дизайнерские решения?</p><p><strong>Мой ответ:</strong> Я опираюсь на исследование пользователей, цели продукта и ограничения команды.</p><p><strong>Улучшение ответа:</strong> Добавить конкретный пример, результат и объяснить, какой компромисс пришлось выбрать.</p>`,
  'interview-detail-2': `<h2 id="dialog-title">UX-исследователь</h2><p><strong>Последний этап отбора:</strong> <span data-detail-stage></span></p><p><strong>Вопрос:</strong> Как вы выбираете метод исследования?</p><p><strong>Мой ответ:</strong> Начинаю с того, на какой вопрос команде нужен ответ, затем учитываю сроки и доступ к участникам.</p><p><strong>Улучшение ответа:</strong> Привести пример: задача, выбранный метод и решение, которое удалось принять.</p>`
};
const stageChoices = ['CV-скрининг', 'HR-интервью', 'Интервью с нанимающим менеджером', 'Отправил тестовое задание'];
const interviewCards = [...document.querySelectorAll('[data-interview-id]')];
const stages = Object.fromEntries(interviewCards.map(card => [card.dataset.interviewId, card.querySelector('[data-stage-value]').textContent]));
try {
  const savedStages = JSON.parse(localStorage.getItem('career-hub-interview-stages') || '{}');
  for (const [id, value] of Object.entries(savedStages)) {
    if (id in stages && stageChoices.includes(value)) stages[id] = value;
  }
} catch { /* The mockup still works when local storage is unavailable. */ }
interviewCards.forEach(card => { card.querySelector('[data-stage-value]').textContent = stages[card.dataset.interviewId]; });

document.querySelectorAll('[data-open]').forEach(button => button.addEventListener('click', () => {
  dialogContent.innerHTML = previews[button.dataset.open];
  dialog.classList.toggle('is-wide-preview', button.dataset.open === 'audio-preview' || button.dataset.open.startsWith('ai-advice-'));
  const detailId = button.dataset.open.match(/^interview-detail-(\d+)$/)?.[1];
  if (detailId) dialogContent.querySelector('[data-detail-stage]').textContent = stages[detailId];
  dialog.showModal();
}));
document.getElementById('close-dialog').addEventListener('click', () => dialog.close());
document.getElementById('dialog-done').addEventListener('click', () => dialog.close());
dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });

let currentInterviewId;
document.querySelectorAll('[data-update-stage]').forEach(button => button.addEventListener('click', () => {
  currentInterviewId = button.dataset.updateStage;
  const card = button.closest('.interview-card');
  const details = [...card.querySelectorAll('.interview-meta span')].map(item => item.textContent);
  document.getElementById('stage-context').textContent = `${card.querySelector('h3').textContent} · ${details.join(' · ')}`;
  stageDialog.querySelectorAll('input[name="stage"]').forEach(input => { input.checked = input.value === stages[currentInterviewId]; });
  stageDialog.showModal();
}));
document.getElementById('save-stage').addEventListener('click', () => {
  const selected = stageDialog.querySelector('input[name="stage"]:checked');
  if (!selected || !currentInterviewId) return;
  stages[currentInterviewId] = selected.value;
  document.querySelector(`[data-interview-id="${currentInterviewId}"] [data-stage-value]`).textContent = selected.value;
  try { localStorage.setItem('career-hub-interview-stages', JSON.stringify(stages)); } catch { /* Keep the change for this visit. */ }
  stageDialog.close();
  showToast('Последний этап отбора обновлён');
});
document.getElementById('close-stage-dialog').addEventListener('click', () => stageDialog.close());
stageDialog.addEventListener('click', event => { if (event.target === stageDialog) stageDialog.close(); });

document.querySelectorAll('[data-resume]').forEach(button => button.addEventListener('click', () => {
  const resume = button.dataset.resume;
  resumeDialog.querySelectorAll('[data-resume-document]').forEach(documentView => { documentView.hidden = documentView.dataset.resumeDocument !== resume; });
  document.getElementById('resume-dialog-title').textContent = resume === 'designer' ? 'Продуктовый дизайнер' : 'UX-исследователь';
  resumeDialog.showModal();
  resumeDialog.scrollTop = 0;
}));
document.getElementById('close-resume-dialog').addEventListener('click', () => resumeDialog.close());
resumeDialog.addEventListener('click', event => { if (event.target === resumeDialog) resumeDialog.close(); });

function showToast(message) { toast.textContent = message; toast.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => toast.classList.remove('show'), 2800); }
document.querySelectorAll('.expand-vacancies').forEach(button => button.addEventListener('click', () => { const card = button.closest('.search-card'); const expanded = button.getAttribute('aria-expanded') !== 'true'; card.querySelectorAll('.extra-vacancy').forEach(item => { if (!item.dataset.removed) item.hidden = !expanded; }); button.setAttribute('aria-expanded', String(expanded)); button.firstChild.textContent = expanded ? 'Свернуть список ' : 'Смотреть все вакансии '; }));
document.querySelectorAll('.vacancy-remove').forEach(button => button.addEventListener('click', () => { const item = button.closest('.vacancy'); item.dataset.removed = 'true'; item.hidden = true; showToast('Вакансия скрыта в этом просмотре'); }));
document.querySelectorAll('[data-refresh]').forEach(button => button.addEventListener('click', () => showToast('Подборка показана на примере. Обновление будет доступно позже.')));
document.querySelectorAll('[data-scroll]').forEach(button => button.addEventListener('click', () => document.getElementById(button.dataset.scroll).scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })));
