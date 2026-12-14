'use strict';

const sharedPresentationFile = 'assets/rationale/presentation-views.json';
const sharedPresentationURL = 'https://raw.githubusercontent.com/heyvian/poly-nation/main/' + sharedPresentationFile;

async function loadSharedPresentation() {
  async function read(url) {
    try {
      const response = await fetch(url, {cache:'no-store',signal:AbortSignal.timeout(8500)});
      if (!response.ok) return null;
      const settings = await response.json();
      return settings?.schemaVersion === 1 && Array.isArray(settings.order) && settings.slides ? settings : null;
    } catch {
      return null;
    }
  }
  return await read(sharedPresentationURL + '?v=' + Date.now()) ?? await read(sharedPresentationFile);
}
