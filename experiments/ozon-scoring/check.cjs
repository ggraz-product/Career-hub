// Bounded experiment on manually verified facts, not a production scorer or scraper.
const assert = require('node:assert/strict');
const sample = require('./sample.json');
const normalize = value => String(value || '').toLocaleLowerCase('ru-RU').replace(/ё/g, 'е').trim();
const words = value => normalize(value).match(/[\p{L}\p{N}]+/gu) || [];

function score(vacancy, filters) {
  if (vacancy.closed) return { score: null, status: 'closed', checks: [] };
  const checks = [];
  const add = (field, state) => checks.push({ field, state });
  const compare = (field, actual, expected) => add(field, actual == null ? 'unknown' : normalize(actual) === normalize(expected) ? 'match' : 'mismatch');

  if (filters.position) {
    // Deliberately lexical: no synonym expansion or candidate suitability inference.
    add('position', !vacancy.title ? 'unknown' : words(filters.position).every(word => words(vacancy.title).includes(word)) ? 'match' : 'mismatch');
  }
  if (filters.keywords?.length) {
    // Only positive evidence is collected in this sample. Missing evidence is unknown.
    add('keywords', filters.keywords.every(keyword => (vacancy.keywordEvidence || []).some(item => normalize(item) === normalize(keyword))) ? 'match' : 'unknown');
  }
  if (filters.experience && filters.experience !== 'any') compare('experience', vacancy.experience, filters.experience);
  if (filters.city) compare('city', vacancy.city, filters.city);
  if (filters.minSalary != null) {
    // No readable vacancy in this sample publishes a salary. Do not invent amounts
    // or claim this experiment validates currency, tax or salary-range comparison.
    assert.equal(vacancy.salary, null, 'Salary-range comparison needs a separate experiment');
    add('salary', 'unknown');
  }
  if (filters.salaryOnly) compare('salaryPublished', vacancy.salaryPublished, true);
  if (filters.employment && filters.employment !== 'any') compare('employment', vacancy.contract, filters.employment);

  const confirmed = checks.filter(check => check.state === 'match').length;
  const status = checks.some(check => check.state === 'mismatch') ? 'excluded' :
    vacancy.closed !== false || checks.some(check => check.state === 'unknown') || vacancy.notes?.length ? 'review' : 'match';
  return { score: checks.length ? Math.round(100 * confirmed / checks.length) : null, status, checks };
}

const results = sample.vacancies.map(vacancy => {
  const result = score(vacancy, sample.filters);
  assert.equal(result.score, vacancy.expected.score, vacancy.id);
  assert.equal(result.status, vacancy.expected.status, vacancy.id);
  return { id: vacancy.id, ...result };
});

// Re-run the same real records with different filters to verify decision boundaries.
const select = sample.vacancies.find(vacancy => vacancy.id === '139281759');
const kpi = sample.vacancies.find(vacancy => vacancy.id === '139166559');
assert.equal(score(select, { ...sample.filters, minSalary: null }).status, 'match');
assert.equal(score(kpi, { ...sample.filters, minSalary: null }).status, 'review');
assert.equal(score(select, { ...sample.filters, employment: 'contract' }).checks.find(check => check.field === 'employment').state, 'unknown');
assert.equal(score(kpi, { ...sample.filters, employment: 'contract' }).checks.find(check => check.field === 'employment').state, 'match');
for (const vacancy of sample.vacancies.filter(item => !item.closed)) {
  assert.equal(score(vacancy, { ...sample.filters, salaryOnly: true }).status, 'excluded');
  assert.equal(score(vacancy, { ...sample.filters, city: 'Санкт-Петербург' }).status, 'excluded');
}
console.log(JSON.stringify({ checkedOn: sample.checkedOn, filters: sample.filters, results, passed: true }, null, 2));
