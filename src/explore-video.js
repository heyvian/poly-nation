'use strict';

// MJPEG puts one independent image in each AVI frame. Sampling less often
// shortens playback without speeding up the visitor or the site simulation.
const EXPLORE_VIDEO_FPS = 24;
const EXPLORE_VIDEO_LIMIT = 384 * 1024 * 1024;

function exploreAvi(width, height, frames) {
  const header = new Uint8Array(224), data = new DataView(header.buffer),
    index = new Uint8Array(8+16*frames.length), table = new DataView(index.buffer), movie = [];
  let cursor = 0, offset = 4, largest = 0;
  function code(id) {
    for (const letter of id) header[cursor++] = letter.charCodeAt(0);
  }
  function uint(value) {
    data.setUint32(cursor,value,true);
    cursor += 4;
  }
  code('RIFF'); uint(0); code('AVI ');
  code('LIST'); uint(192); code('hdrl');
  code('avih'); uint(56);
  for (const value of [Math.round(1e6/EXPLORE_VIDEO_FPS),0,0,16,frames.length,0,1,0,width,height,0,0,0,0])
    uint(value);
  code('LIST'); uint(116); code('strl');
  code('strh'); uint(56); code('vids'); code('MJPG');
  for (const value of [0,0,0,1,EXPLORE_VIDEO_FPS,0,frames.length,0,0xffffffff,0]) uint(value);
  uint(0); uint(width+height*65536);
  code('strf'); uint(40);
  uint(40); uint(width); uint(height); uint(24*65536+1);
  code('MJPG');
  for (const value of [width*height*3,0,0,0,0]) uint(value);
  code('LIST'); uint(0); code('movi');

  index.set([105,100,120,49]); // idx1
  table.setUint32(4,index.length-8,true);
  for (const [i,frame] of frames.entries()) {
    const chunk = new Uint8Array([48,48,100,99,0,0,0,0]); // 00dc
    new DataView(chunk.buffer).setUint32(4,frame.size,true);
    movie.push(chunk,frame);
    if (frame.size%2) movie.push(new Uint8Array(1));
    const entry = 8+16*i;
    index.set(chunk.subarray(0,4),entry);
    table.setUint32(entry+4,16,true);
    table.setUint32(entry+8,offset,true);
    table.setUint32(entry+12,frame.size,true);
    offset += 8+frame.size+(frame.size%2);
    largest = Math.max(largest,frame.size);
  }
  data.setUint32(4,header.length+offset-4+index.length-8,true);
  data.setUint32(36,largest*EXPLORE_VIDEO_FPS,true);
  data.setUint32(60,largest,true);
  data.setUint32(144,largest,true);
  data.setUint32(216,offset,true);
  return new Blob([header,...movie,index],{type:'video/x-msvideo'});
}

function recordExploreHyperlapse(canvas, speed, finish) {
  const sample = document.createElement('canvas'), scale = Math.min(1,1280/canvas.width,720/canvas.height),
    interval = 1000*speed/EXPLORE_VIDEO_FPS, frames = [];
  sample.width = Math.max(2,Math.round(canvas.width*scale/2)*2);
  sample.height = Math.max(2,Math.round(canvas.height*scale/2)*2);
  const image = sample.getContext('2d',{alpha:false});
  let first, end, previous, busy = false, closed = false, bytes = 0, notice = '';
  function holdFrame(count) {
    while (previous && frames.length < count && bytes + previous.size + 24 < EXPLORE_VIDEO_LIMIT) {
      frames.push(previous);
      bytes += previous.size+24;
    }
  }
  function done() {
    if (first !== undefined) holdFrame(Math.ceil((end-first)/interval));
    const blob = frames.length ? exploreAvi(sample.width,sample.height,frames) : null;
    sample.width = sample.height = 0;
    finish(blob,notice);
  }
  function stop(message = '') {
    if (closed) return;
    closed = true;
    end = performance.now();
    notice = message;
    if (!busy) done();
  }
  function capture(now) {
    if (closed || busy) return;
    first ??= now;
    const slot = Math.floor((now-first)/interval);
    if (slot < frames.length) return;
    busy = true;
    image.drawImage(canvas,0,0,sample.width,sample.height);
    sample.toBlob(blob => {
      busy = false;
      if (blob?.type === 'image/jpeg') {
        // Duplicate the preceding frame during a slow render to hold the chosen playback rate.
        holdFrame(slot);
        if (bytes+blob.size+24 < EXPLORE_VIDEO_LIMIT) {
          frames.push(blob);
          previous = blob;
          bytes += blob.size+24;
        } else if (!closed) return stop('Recording size limit reached. Your clip is ready to save.');
      } else if (!closed) return stop('The browser could not capture a frame.');
      if (closed) done();
    },'image/jpeg',0.82);
  }
  return { capture, stop };
}
