'use strict';

const chapters = [...document.querySelectorAll('.dr-record-stage:has(.dr-decision-entry)')];
const entries = chapters.flatMap(chapter => [...chapter.querySelectorAll('.dr-decision-entry')]);
const search = document.querySelector('#drDecisionSearch');
const toggle = document.querySelector('#drExpandDecisions');
const count = document.querySelector('#drDecisionCount');

function updateToggle() {
  const visible = entries.filter(entry => !entry.hidden);
  const expanded = visible.length > 0 && visible.every(entry => entry.open);
  toggle.textContent = expanded ? 'Collapse all decisions' : 'Expand all decisions';
  toggle.setAttribute('aria-pressed', String(expanded));
  toggle.disabled = visible.length === 0;
}

function filterDecisions() {
  const words = search.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
  let matches = 0;
  for (const chapter of chapters) {
    const items = [...chapter.querySelectorAll('.dr-decision-entry')];
    for (const entry of items) {
      const text = entry.textContent.toLowerCase();
      entry.hidden = !words.every(word => text.includes(word));
      if (!entry.hidden) matches++;
    }
    chapter.hidden = items.every(entry => entry.hidden);
  }
  count.value = words.length ? `${matches} of ${entries.length} decisions` : `${entries.length} decisions`;
  updateToggle();
}

function showLinkedDecision() {
  const entry = document.getElementById(location.hash.slice(1));
  if (!entry?.matches('.dr-decision-entry')) return;
  if (entry.hidden) {
    search.value = '';
    filterDecisions();
  }
  entry.open = true;
  entry.scrollIntoView({block: 'start'});
}

search.addEventListener('input', filterDecisions);
toggle.addEventListener('click', () => {
  const expand = toggle.getAttribute('aria-pressed') !== 'true';
  entries.filter(entry => !entry.hidden).forEach(entry => { entry.open = expand; });
  updateToggle();
});
for (const entry of entries) entry.addEventListener('toggle', updateToggle);
window.addEventListener('hashchange', showLinkedDecision);
filterDecisions();
showLinkedDecision();
