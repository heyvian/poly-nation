'use strict';

const WEB_FRAME_RATE_KEY = 'poly-nation-web-frame-rate';
const webFrameRateControl = document.getElementById('exploreFrameRate');
let webFrameRate = 30;
try { if (localStorage.getItem(WEB_FRAME_RATE_KEY)==='60') webFrameRate = 60; } catch {}
webFrameRateControl.value = String(webFrameRate);
webFrameRateControl.addEventListener('change',()=>{
  webFrameRate = webFrameRateControl.value==='60' ? 60 : 30;
  try { localStorage.setItem(WEB_FRAME_RATE_KEY,String(webFrameRate)); } catch {}
});

function createWebFramePacer() {
  let due = -Infinity, rate = webFrameRate;
  return now => {
    const interval = 1000/webFrameRate;
    if (rate !== webFrameRate || now-due >= interval) due = now;
    rate = webFrameRate;
    // Carry the deadline forward to handle 60, 120 and 144 Hz displays without drift.
    if (now+.85 < due) return false;
    due += interval;
    return true;
  };
}

function limitWebPaint(paint) {
  const allowed = createWebFramePacer();
  let pending = 0;
  function draw(now) {
    if (!allowed(now)) {
      pending = requestAnimationFrame(draw);
      return;
    }
    pending = 0;
    paint();
  }
  return () => {
    if (!pending) draw(performance.now());
  };
}
