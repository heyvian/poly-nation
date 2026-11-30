'use strict';

// Use the same slide and decision navigation in the standalone presentation as in the lab.
initRationaleSlides(document.getElementById('designRationale'));
// Print the standalone rationale using its print layout.
document.getElementById('drPrint').onclick = () => window.print();
