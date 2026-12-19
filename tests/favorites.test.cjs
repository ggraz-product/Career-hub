const test = require('node:test');
const assert = require('node:assert/strict');
const FavoritesModel = require('../favorites-model.js');

const sample = () => [
  { id: 'one', position: 'Аналитик', vacancies: [
    { sourceId: 'ozon', id: '123', url: 'https://career.ozon.ru/vacancy/123' },
    { sourceId: 'hh', id: '456', url: 'https://hh.ru/vacancy/456', status: 'hr-interview' }
  ] },
  { id: 'two', position: 'Исследователь', vacancies: [
    { sourceId: 'ozon', id: '123', url: 'https://career.ozon.ru/vacancy/123' }
  ] }
];

test('statuses have the requested order and legacy links get the initial status', () => {
  assert.deepEqual(FavoritesModel.statuses.map(item => item.label), [
    'Добавлено в Избранное', 'Отправлено резюме', 'Получил тестовое задание',
    'Отправил тестовое задание', 'Интервью с HR', 'Интервью с нанимающим',
    'Жду обратную связь', 'Получил оффер'
  ]);
  assert.equal(FavoritesModel.normalizeStatus(undefined), 'favorite');
  assert.equal(FavoritesModel.normalizeStatus('unknown'), 'favorite');
});

test('one vacancy in two searches is shown once and shares one status', () => {
  const searches = sample();
  const entries = FavoritesModel.collect(searches);
  assert.equal(entries.length, 2);
  assert.deepEqual(entries[0].searchNames, ['Аналитик', 'Исследователь']);
  const updated = FavoritesModel.setStatus(searches, 'ozon:123', 'offer');
  assert.equal(updated[0].vacancies[0].status, 'offer');
  assert.equal(updated[1].vacancies[0].status, 'offer');
  assert.equal(FavoritesModel.statusOf(updated, 'ozon:123'), 'offer');
  assert.equal(searches[0].vacancies[0].status, undefined);
  assert.equal(FavoritesModel.setStatus(searches, 'ozon:123', 'invalid'), null);
});

test('removing a favorite clears every search without touching other links', () => {
  const updated = FavoritesModel.remove(sample(), 'ozon:123');
  assert.equal(FavoritesModel.collect(updated).length, 1);
  assert.equal(updated[0].vacancies[0].id, '456');
  assert.equal(updated[1].vacancies.length, 0);
});
