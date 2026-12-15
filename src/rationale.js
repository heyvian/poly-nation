'use strict';

function addWaterCityOrigin(root) {
  const origin = WATER_CITY_ORIGIN, article = document.createElement('article'),
    [illustrations, heading, body] = origin.blocks;
  article.id = origin.id;
  article.className = 'dr-section';
  article.innerHTML = `<div class="dr-section-heading"><span></span><h2></h2><p></p></div>
    <div class="dr-media-pair dr-origin-figures"></div><h3></h3><p></p>`;
  article.querySelector('span').textContent = origin.eyebrow;
  article.querySelector('h2').textContent = origin.title;
  article.querySelector('p').textContent = origin.lead;
  article.querySelector('h3').textContent = heading.text;
  article.lastElementChild.textContent = body.text;
  const pair = article.querySelector('.dr-origin-figures');
  for (const visual of illustrations.items) {
    const figure = document.createElement('figure'), image = document.createElement('img'),
      caption = document.createElement('figcaption'), credit = document.createElement('span');
    figure.className = 'dr-model-figure';
    Object.assign(image,{src:visual.image,alt:visual.description,width:visual.width,height:visual.height});
    credit.className = 'dr-project-image-source';
    credit.textContent = visual.credit;
    caption.append(visual.text,' ',credit);
    figure.append(image,caption);
    pair.append(figure);
  }
  const link = document.createElement('a');
  link.href = `#${origin.id}`;
  link.textContent = origin.topic;
  root.querySelector('.dr-nav a[href="#drSite"]').before(link);
  root.querySelector('#drSite').before(article);
}

function addPlacementFlow(root) {
  const target = root.querySelector('[data-placement-flow]');
  if (!target) return;
  const flow = MODULE_PLACEMENT;
  const copy = (tag,text) => {
    const element = document.createElement(tag);
    element.textContent = text;
    return element;
  };
  for (const stage of flow.stages) {
    const section = document.createElement('section'), row = document.createElement('ul');
    section.className = 'dr-placement-stage';
    row.className = 'dr-placement-cards';
    row.dataset.columns = stage.cards.length;
    for (const card of stage.cards) {
      const item = document.createElement('li');
      if (card.tone) item.dataset.tone = card.tone;
      item.append(copy('h4',card.title),copy('p',card.text));
      row.append(item);
    }
    section.append(copy('h3',stage.title));
    if (stage.note) section.append(copy('small',stage.note));
    section.append(row);
    target.append(section);
  }
  const result = document.createElement('section');
  result.className = 'dr-placement-result';
  result.append(copy('strong',flow.result),copy('p',flow.note));
  target.append(result);
}

// Keep the jury deck's navigation independent of the lab. Print CSS reveals every topic.
function initRationaleSlides(root, onSlide) {
  addWaterCityOrigin(root);
  addPlacementFlow(root);
  const slides = [...root.querySelectorAll('.dr-hero, article.dr-section')],
    previous = root.querySelector('#drPrevious'),
    next = root.querySelector('#drNext'),
    status = root.querySelector('#drSlideStatus'),
    navigation = root.querySelector('.dr-nav'),
    links = [...navigation.querySelectorAll('a')],
    decisionToggle = root.querySelector('#drExpandDecisions'),
    decisions = [...root.querySelectorAll('.dr-decision-entry')];
  const slideId = (slide) => slide.id || slide.querySelector('h2').id;
  const resolveSlideId = (id) => id === 'dr07' ? 'dr08' : id;
  const hasCover = () => slideId(slides[0]) === 'drTitle' && slides[1]?.id === 'drWaterCity';
  let current = 0;
  slides.forEach((slide) => slide.classList.add('dr-slide'));
  root.classList.add('dr-slide-deck');
  const controls = previous.parentElement, top = root.querySelector('.dr-top'),
    topics = document.createElement('select'), topic = document.createElement('label'),
    tools = document.createElement('div');
  tools.className = 'dr-reading-tools';
  top.before(tools);
  tools.append(top,navigation,controls);
  topic.className = 'dr-topic';
  topics.id = 'drTopic';
  topics.setAttribute('aria-label','Topic');
  topic.append('Topic',topics);
  const populateTopics = () => topics.replaceChildren(...slides.map((slide,i)=>new Option(
    links.find(link=>link.hash.slice(1)===slideId(slide))?.textContent.replace(/^\d+ /,'') ?? slide.querySelector('h2').textContent,i)));
  populateTopics();
  topics.onchange = ()=>show(topics.selectedIndex,false,true);
  controls.prepend(topic);
  addRationaleDrawingViewer(root);
  // Keep the active heading, topic link and slide count in step during a presentation.
  function show(index, focus, resetScroll = focus) {
    const outgoing = slides[current];
    current = Math.min(slides.length - 1, Math.max(0, index));
    const closing = slideId(slides[current]) === 'drClosing';
    if (outgoing !== slides[current])
      for (const slide of slides) slide.toggleAttribute('data-closing-outgoing',closing && slide === outgoing);
    for (const [i, slide] of slides.entries())
      slide.toggleAttribute('data-current-slide', i === current);
    for (const link of links)
      link.setAttribute(
        'aria-current',
        link.hash.slice(1) === slideId(slides[current]) ? 'step' : 'false'
      );
    previous.disabled = current === 0;
    next.disabled = current === slides.length - 1;
    topics.selectedIndex = current;
    const cover = hasCover();
    status.value = cover && current === 0 ? 'Cover' : `${current + 1 - cover} / ${slides.length - cover}`;
    onSlide?.(slides[current]);
    if (focus && !(closing && root.classList.contains('dr-presenting'))) {
      const heading = slides[current].querySelector('h2');
      heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
    }
    if (resetScroll && !(closing && root.classList.contains('dr-presenting'))) {
      root.scrollTop = 0;
      root.querySelector('.dr-wrap').scrollTop = 0;
      window.scrollTo(0, 0);
    }
  }
  for (const link of links) {
    link.addEventListener('click', (event) => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      const target = slides.findIndex((slide) => slideId(slide) === link.hash.slice(1));
      if (target >= 0) show(target, true);
    });
  }
  previous.onclick = () => show(current - 1, true);
  next.onclick = () => show(current + 1, true);
  root.querySelector('#drClosingBack')?.addEventListener('click',previous.onclick);
  if (decisionToggle && decisions.length) {
    const allExpanded = () => decisions.every((entry) => entry.open);
    const syncDecisionToggle = () => {
      decisionToggle.textContent = allExpanded() ? 'Collapse all decisions' : 'Expand all decisions';
    };
    decisionToggle.onclick = () => {
      const expand = !allExpanded();
      for (const entry of decisions) entry.open = expand;
      syncDecisionToggle();
    };
    for (const entry of decisions) entry.addEventListener('toggle', syncDecisionToggle);
    // Include the full decision record in print, then restore the reader's open entries.
    let closedForPrint;
    window.addEventListener('beforeprint', () => {
      if (root.hidden || closedForPrint) return;
      closedForPrint = decisions.filter((entry) => !entry.open);
      for (const entry of closedForPrint) entry.open = true;
    });
    window.addEventListener('afterprint', () => {
      if (!closedForPrint) return;
      for (const entry of closedForPrint) entry.open = false;
      closedForPrint = null;
    });
  }
  // Keep the decision archive and wide figures available to their own keyboard interactions.
  root.addEventListener('keydown', (event) => {
    const positions = {
      ArrowLeft: current - 1,
      ArrowRight: current + 1,
      Home: 0,
      End: slides.length - 1
    };
    if (!Object.hasOwn(positions, event.key) || event.altKey || event.ctrlKey || event.metaKey ||
      event.target.closest('input,select,textarea,.dr-decision-entry,.dr-record-controls,.dr-wide-scroll,.dr-drawing-viewer') ||
      (event.target.closest('.dr-live') && !root.classList.contains('dr-closing')))
      return;
    event.preventDefault();
    show(positions[event.key], true);
  });
  // A citation can point to a whole topic, a chapter or an individual design decision.
  function showFragment() {
    const fragment = resolveSlideId(location.hash.slice(1)),
      target = document.getElementById(fragment),
      index = slides.findIndex((slide) => slideId(slide) === fragment || (target && slide.contains(target)));
    if (index < 0) return false;
    const entry = target?.closest('.dr-decision-entry');
    if (entry) entry.open = true;
    show(index, false);
    if (target?.closest('.dr-record-stage')) requestAnimationFrame(() => target.scrollIntoView());
    return true;
  }
  if (!showFragment()) show(0, false);
  root.addEventListener('presentation-order',event=>{
    if (!Array.isArray(event.detail)) return;
    const byId = new Map(slides.map(slide=>[slideId(slide),slide])), active = slides[current],
      ending = [byId.get('dr12'),byId.get('drClosing')].filter(Boolean),
      ordered = [...new Set(event.detail)].flatMap(id=>byId.has(id) && !ending.includes(byId.get(id)) ? [byId.get(id)] : []);
    for (const slide of slides) if (!ordered.includes(slide) && !ending.includes(slide)) ordered.push(slide);
    ordered.push(...ending);
    if (slides.every((slide,i)=>slide === ordered[i])) return;
    const anchor = slides.at(-1).nextSibling, parent = slides.at(-1).parentNode;
    for (const slide of ordered) parent.insertBefore(slide,anchor);
    const linksById = new Map(links.map(link=>[link.hash.slice(1),link]));
    for (const slide of ordered) {
      const link = linksById.get(slideId(slide));
      if (link) navigation.append(link);
    }
    slides.splice(0,slides.length,...ordered);
    populateTopics();
    show(slides.indexOf(active),false);
  });
  window.addEventListener('hashchange', showFragment);
  return {
    showFragment,
    exportDesign: () => ({ slide: slideId(slides[current]), expanded: decisions.flatMap((entry, index) => entry.open ? [index] : []) }),
    restoreDesign(saved) {
      const index = slides.findIndex(slide => slideId(slide) === resolveSlideId(saved?.slide));
      if (index >= 0) show(index, false);
      if (Array.isArray(saved?.expanded))
        decisions.forEach((entry, index) => { entry.open = saved.expanded.includes(index); });
    }
  };
}

// Give plan and section lettering enough room on a phone while keeping the slide in place.
function addRationaleDrawingViewer(root) {
  const diagrams = [...root.querySelectorAll('.dr-model-figure img:is([data-project-image],[data-rationale-drawing])')]
    .filter(({ dataset }) => !['site','boarding','summer','winter'].includes(dataset.projectImage));
  if (!diagrams.length) return;
  const viewer = document.createElement('dialog');
  viewer.className = 'dr-drawing-viewer';
  viewer.setAttribute('aria-label', 'Enlarged drawing');
  viewer.innerHTML = `<form method="dialog"><button autofocus>Close drawing</button></form>
    <div class="dr-drawing-scroll" tabindex="0" aria-label="Scrollable drawing"><img alt=""></div>`;
  root.append(viewer);
  const enlarged = viewer.querySelector('img'), scroll = viewer.querySelector('.dr-drawing-scroll');
  viewer.addEventListener('close', () => enlarged.removeAttribute('src'));
  for (const img of diagrams) {
    const open = document.createElement('button');
    open.type = 'button';
    open.className = 'dr-enlarge-drawing';
    open.textContent = 'Enlarge drawing';
    open.addEventListener('click', () => {
      enlarged.src = img.currentSrc || img.src;
      enlarged.alt = img.alt;
      viewer.showModal();
      scroll.scrollTo(0,0);
    });
    img.closest('figure').querySelector('figcaption').append(' ',open);
  }
}
