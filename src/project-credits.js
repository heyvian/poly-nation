'use strict';

{
  const dialog = document.getElementById('projectCredits'), entries = document.getElementById('projectCreditsEntries');
  let loaded = false;
  document.getElementById('openProjectCredits').addEventListener('click',async () => {
    dialog.showModal();
    if (loaded) return;
    entries.textContent = 'Loading credits…';
    try {
      const response = await fetch('assets/project-credits.json');
      if (!response.ok) throw new Error('Credits unavailable');
      const groups = await response.json();
      const fragment = document.createDocumentFragment();
      for (const group of groups) {
        const heading = document.createElement('h3');
        heading.textContent = group.title;
        fragment.append(heading);
        for (const {name,note,url} of group.entries) {
          const paragraph = document.createElement('p'), source = document.createElement('a');
          source.href = url;
          source.target = '_blank';
          source.rel = 'noopener';
          source.textContent = name;
          paragraph.append(document.createTextNode(note+' '),source);
          fragment.append(paragraph);
        }
      }
      entries.replaceChildren(fragment);
      loaded = true;
    } catch {
      entries.textContent = 'Credits could not be loaded.';
    }
  });
}
