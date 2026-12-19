const VacancyChips = (() => {
  const kinds = {
    'Направление': { className: 'direction', icon: '#i-briefcase' },
    'Особенности': { className: 'technology', icon: '#i-grid' },
    'Теги': { className: 'tag', icon: '#i-spark' }
  };

  function fill(container, label, values) {
    const kind = kinds[label];
    if (!kind || !Array.isArray(values)) return false;
    if (!values.length) { container.textContent = 'Нет данных'; return true; }
    const list = document.createElement('span');
    list.className = 'vacancy-chip-list';
    for (const value of values) {
      const chip = document.createElement('span');
      chip.className = `vacancy-chip is-${kind.className}`;
      const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      icon.setAttribute('class', 'icon');
      icon.setAttribute('aria-hidden', 'true');
      const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
      use.setAttribute('href', kind.icon);
      icon.append(use);
      const text = document.createElement('span');
      text.textContent = value;
      chip.append(icon, text);
      list.append(chip);
    }
    container.append(list);
    return true;
  }
  return { fill };
})();
