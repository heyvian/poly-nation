'use strict';

// Use the same slide and decision navigation in the standalone presentation as in the lab.
const rationalePage = document.getElementById('designRationale');
initRationaleSlides(rationalePage);
fetch('assets/rationale/presentation-views.json',{cache:'no-cache'}).then(response=>response.ok ? response.json() : null)
  .then(config=>{
    if (config?.schemaVersion === 1) rationalePage.dispatchEvent(new CustomEvent('presentation-order',{detail:config.order}));
  }).catch(()=>{});
// Print the standalone rationale using its print layout.
document.getElementById('drPrint').onclick = () => window.print();
