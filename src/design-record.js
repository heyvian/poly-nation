'use strict';

const chapters = [...document.querySelectorAll('#drDecisionChapters .dr-record-stage')];
const entries = chapters.flatMap(chapter => [...chapter.querySelectorAll('.dr-decision-entry')]);
const search = document.querySelector('#drDecisionSearch');
const count = document.querySelector('#drDecisionCount');
const links = [...document.querySelectorAll('.record-navigation a[href^="#"]')];
const landmarks = links.map(link => ({link, section:document.getElementById(link.hash.slice(1))}))
  .filter(item => item.section);
let frame = 0;

function highlightChapter() {
  frame = 0;
  let current = landmarks[0];
  for (const item of landmarks) {
    if (item.section.offsetHeight && item.section.getBoundingClientRect().top <= 88 &&
        item.section.offsetTop >= current.section.offsetTop) current = item;
  }
  for (const {link} of landmarks) {
    if (link === current.link) link.setAttribute('aria-current', 'location');
    else link.removeAttribute('aria-current');
  }
}

function scheduleHighlight() {
  if (!frame) frame = requestAnimationFrame(highlightChapter);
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
  scheduleHighlight();
}

function showLinkedDecision() {
  const entry = document.getElementById(location.hash.slice(1));
  if (!entry?.matches('.dr-decision-entry') || !entry.hidden) return;
  search.value = '';
  filterDecisions();
  entry.scrollIntoView({block:'start'});
}

search.closest('.record-search').hidden = false;
search.addEventListener('input', filterDecisions);
window.addEventListener('hashchange', showLinkedDecision);
window.addEventListener('scroll', scheduleHighlight, {passive:true});
window.addEventListener('resize', scheduleHighlight);
filterDecisions();
showLinkedDecision();
