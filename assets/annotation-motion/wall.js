// Shared by the homepage and the versioned preview. Keep queries local to the wall.
const section = document.querySelector('#scaling[data-video-wall]');
const $ = s => section.querySelector(s);
const tabs = [...section.querySelectorAll('#sources button')];
const fields = [...section.querySelectorAll('#fields button')];
const preference = matchMedia('(prefers-reduced-motion: reduce)');
const preview = section.closest('.preview');
let visible = false, animation = 0;
const wall = $('#wall'), video = $('video'), statusBox = $('#loading');
const base = $('#base'), reveal = $('#reveal'), beam = $('#beam');
const motion = $('#motion');
const floating = section.hasAttribute('data-floating');
const inset = floating || section.hasAttribute('data-inset');
const legacy = section.dataset.version === '2';
const files = legacy
  ? ['dex-grid','aoe-grid','coin-native','nv-grid']
  : ['dex-hd','aoe-hd','coin-hd','nv-hd'];
const W = legacy ? 256 : 384, H = legacy ? 144 : 216;
const hold = 3.2, wipe = 1.6;
const cycle = fields.length * hold + (fields.length - 1) * wipe;
const cache = new Map(), visits = [0,0,0,0];
let dataset = -1, ready = false, playing = !preference.matches, pending = 0;
let elapsed = 0, priorTime = 0, previousLayer = -1, previousReveal = -1;
let cols = 5, rows = 4, width = 0, cells = [], dirty = true;

// Use the actual homepage column, reserving the measured caption and controls.
function layout() {
  const available = $('.chapter').getBoundingClientRect().width;
  // Leave space for the compact chapter navigation after a direct anchor jump.
  const extra = preview
    ? document.querySelector('.versions').offsetHeight + parseFloat(getComputedStyle(preview).paddingTop)
      + parseFloat(getComputedStyle(preview).paddingBottom)
    : (parseFloat(getComputedStyle(section).scrollMarginTop) || 0) + 12;
  const chrome = section.offsetHeight - wall.offsetHeight + extra + 2;
  const height = Math.max(120, window.innerHeight - chrome);
  const grids = available < 510
    ? [[2,6],[2,5],[2,4],[3,4],[3,3],[3,2]]
    : [[4,5],[4,4],[5,4],[5,3],[6,3],[6,2],[3,6],[3,5],[3,4]];
  const score = ([c,r]) => {
    const needed = available * r * H / (c * W);
    // Prefer filling the column over shrinking all clips to fit one extra row.
    return Math.min(needed / height, (height / needed) ** 1.7) * (c*r >= 16 ? 1.05 : 1);
  };
  [cols,rows] = grids.sort((a,b) => score(b)-score(a))[0];
  width = Math.min(available, height * cols * W / (rows * H));
  wall.style.width = width + 'px';
  wall.style.aspectRatio = (cols*W) + '/' + (rows*H);
  base.width = reveal.width = cols * W;
  base.height = reveal.height = rows * H;
  compose();
  draw();
}

// Each field contains the same twenty source clips in two rows of ten.
// Rotate the first clip so smaller screens also see the entire collection.
function compose() {
  if (dataset < 0) return;
  const offset = Math.max(0,visits[dataset]-1) * 7;
  cells = Array.from({length:cols * rows}, (_,i) => {
    const t = (offset + i) % 20;
    return {x:i%cols, y:Math.floor(i/cols), sx:t%10, sy:Math.floor(t/10)};
  });
  $('#total').textContent = cells.length + ' clips';
  dirty = true;
}
// The HD atlas uses the same two MANO silhouettes for Contact and Response.
// Recover their outline once from the Contact row. Its green channel separates
// both the pale and the green surface from the darkened video behind it.
// No pixel reads on the playback path, and no thresholding of the predictions.
const cutout = document.createElement('canvas');
const mask = document.createElement('canvas');
const box = document.createElement('canvas');
let maskReady = false;
function prepareMask() {
  const sample = document.createElement('canvas');
  sample.width = W;
  sample.height = H;
  const ctx = sample.getContext('2d', {willReadFrequently:true});
  const count = new Uint8Array(W * H);
  for (let t = 0; t < 20; t++) {
    ctx.drawImage(video, t%10*W, (6+Math.floor(t/10))*H, W,H, 0,0,W,H);
    const pixels = ctx.getImageData(0,0,W,H).data;
    for (let j = 0; j < count.length; j++) {
      if (pixels[j*4+1] > 137) count[j]++;
    }
  }
  mask.width = W;
  mask.height = H;
  const m = mask.getContext('2d');
  const matte = m.createImageData(W,H);
  for (let j = 0; j < count.length; j++) {
    matte.data[j*4+3] = Math.round(count[j] * 255 / 20);
  }
  m.putImageData(matte,0,0);
  maskReady = true;
}

// Pre-render the backing once per size. The v5 falloff follows the palms,
// leaving the center of each RGB frame unobscured even on bright footage.
const padX = floating ? 26 : 0, padY = floating ? 19 : 0;
function prepareBacking(dw,dh) {
  box.width = dw + 2*padX;
  box.height = dh + 2*padY;
  const b = box.getContext('2d');
  if (!floating) {
    b.beginPath();
    b.roundRect(1,1,dw-2,dh-2,10);
    b.fillStyle = 'rgba(9,25,38,.82)';
    b.fill();
    b.lineWidth = 1.4;
    b.strokeStyle = 'rgba(245,252,255,.54)';
    b.stroke();
    return;
  }
  b.save();
  b.translate(box.width/2,box.height/2);
  b.scale(box.width/2,box.height/2);
  const shade = b.createRadialGradient(0,0,0,0,0,1);
  shade.addColorStop(0,'rgba(6,21,34,.39)');
  shade.addColorStop(.52,'rgba(6,21,34,.32)');
  shade.addColorStop(.80,'rgba(6,21,34,.10)');
  shade.addColorStop(1,'rgba(6,21,34,0)');
  b.fillStyle = shade;
  b.fillRect(-1,-1,2,2);
  b.restore();
  b.shadowColor = 'rgba(1,13,24,.8)';
  b.shadowOffsetY = 1;
  b.shadowBlur = 4;
  b.drawImage(mask,24,13,336,189,padX,padY,dw,dh);
}
function paintHands(ctx,layer) {
  if (!maskReady) prepareMask();
  const compact = width / cols < 200;
  // The silhouette fills 312 of the 336 source pixels, about 28% of a tile.
  const dw = floating ? (compact ? 128 : 116) : (compact ? 144 : 128);
  const dh = Math.round(dw * 9 / 16);
  if (cutout.width !== cols*dw || cutout.height !== rows*dh) {
    cutout.width = cols * dw;
    cutout.height = rows * dh;
    prepareBacking(dw,dh);
  }
  const hands = cutout.getContext('2d');
  hands.clearRect(0,0,cutout.width,cutout.height);
  for (const {x,y} of cells) {
    hands.drawImage(mask,24,13,336,189,x*dw,y*dh,dw,dh);
  }
  hands.globalCompositeOperation = 'source-atop';
  for (const {x,y,sx,sy} of cells) {
    hands.drawImage(video,sx*W+24,(layer*2+sy)*H+13,336,189,x*dw,y*dh,dw,dh);
  }
  hands.globalCompositeOperation = 'source-over';
  // Clip the outer glow to its own tile without touching the grid lines.
  const trimX = Math.max(0,padX-7), trimY = Math.max(0,padY-7);
  const bw = box.width-trimX, bh = box.height-trimY;
  for (const {x,y} of cells) {
    const left = (x+1)*W - dw - 8, top = y*H + 8;
    ctx.drawImage(box,0,trimY,bw,bh,left-padX,top-padY+trimY,bw,bh);
    ctx.drawImage(cutout,x*dw,y*dh,dw,dh,left,top,dw,dh);
  }
}
function paint(canvas, layer) {
  const ctx = canvas.getContext('2d', {alpha:false});
  const tiles = inset && layer >= 3 ? 0 : layer;
  ctx.strokeStyle = '#f4f7f8';
  ctx.lineWidth = legacy ? 1.5 : 2;
  ctx.beginPath();
  for (const {x,y,sx,sy} of cells) {
    ctx.drawImage(video,sx*W,(tiles*2+sy)*H,W,H,x*W,y*H,W,H);
    ctx.rect(x*W,y*H,W,H);
  }
  ctx.stroke();
  if (inset && layer >= 3) paintHands(ctx,layer);
}
function draw() {
  if (!ready || video.readyState < 2) return;
  const layer = Math.min(4, Math.floor(elapsed / (hold + wipe)));
  const frac = Math.max(0, Math.min(1, (elapsed - layer * (hold + wipe) - hold) / wipe));
  const incoming = frac > 0 && layer < 4 ? layer+1 : -1;
  if (dirty || previousLayer !== layer) paint(base,layer);
  if (incoming >= 0 && (dirty || previousReveal !== incoming)) paint(reveal,incoming);
  if (previousLayer !== layer || previousReveal !== incoming) {
    fields.forEach((b,i) => b.setAttribute('aria-pressed',i === (incoming >= 0 ? incoming : layer)));
    reveal.hidden = beam.hidden = incoming < 0;
    previousLayer = layer;
    previousReveal = incoming;
  }
  dirty = false;
  if (incoming >= 0) {
    const f = frac*frac*(3-2*frac), reverse = layer%2;
    reveal.style.clipPath = reverse ? 'inset(0 0 0 '+100*(1-f)+'%)' : 'inset(0 '+100*(1-f)+'% 0 0)';
    beam.style.transform = 'translateX('+(width*(reverse ? 1-f : f)-1)+'px) scaleX('+(reverse ? -1 : 1)+')';
  }
  tabs[dataset].style.setProperty('--progress',Math.max(.015,elapsed/cycle));
}
// Update pixels once per decoded frame. Only the wipe and progress use display refresh.
let frame = -1;
function decoded() {
  dirty = true;
  video.requestVideoFrameCallback(decoded);
}
if (video.requestVideoFrameCallback) video.requestVideoFrameCallback(decoded);
function loop() {
  animation = 0;
  if (!ready || !playing || !visible || document.hidden) return;
  if (!video.paused && !video.seeking) {
    const t = video.currentTime, delta = t-priorTime;
    priorTime = t;
    elapsed += Math.max(0,delta < -hold/2 ? delta+hold : delta);
    if (!video.requestVideoFrameCallback) {
      const current = Math.floor(t*15);
      dirty ||= frame !== current;
      frame = current;
    }
    const next = (dataset+1)%files.length;
    if (elapsed >= cycle) changeSource(next);
    else {
      if (elapsed > cycle-5 && !cache.has(next)) media(next).catch(() => {});
      draw();
    }
  }
  animation = requestAnimationFrame(loop);
}
function playback(on) {
  playing = on;
  const label = on ? 'Pause' : 'Play';
  motion.querySelector('span').textContent = label;
  motion.querySelector('path').setAttribute('d',on ? 'M6 4h4v16H6zm8 0h4v16h-4z' : 'M6 3.5 20 12 6 20.5z');
  motion.setAttribute('aria-label',label+' annotation playback');
  if (!ready || !on || !visible || document.hidden) {
    cancelAnimationFrame(animation);
    animation = 0;
    video.pause();
    return;
  }
  priorTime = video.currentTime;
  if (!animation) animation = requestAnimationFrame(loop);
  video.play().catch(e => { if (e.name !== 'AbortError' && ready) playback(false); });
}
function media(index) {
  if (!cache.has(index)) {
    cache.set(index,fetch(new URL(files[index]+'.mp4', import.meta.url)).then(r => {
      if (!r.ok) throw Error(r.status);
      return r.blob();
    }).then(blob => URL.createObjectURL(blob)).catch(e => {
      cache.delete(index);
      throw e;
    }));
  }
  return cache.get(index);
}
function failed() {
  ready = false;
  statusBox.hidden = false;
  statusBox.innerHTML = 'Could not load video.<button>Retry</button>';
  statusBox.firstElementChild.onclick = () => changeSource(dataset);
}
async function changeSource(index, field = 0) {
  if (ready && index === dataset) {
    elapsed = field * (hold + wipe);
    priorTime = video.currentTime;
    draw();
    return;
  }
  const id = ++pending;
  ready = false;
  video.pause();
  dataset = index;
  elapsed = field * (hold + wipe);
  tabs.forEach((b,i) => {
    b.setAttribute('aria-pressed',i === index);
    b.style.setProperty('--progress',0);
  });
  fields.forEach((b,i) => b.setAttribute('aria-pressed',i === field));
  statusBox.textContent = 'Loading clips…';
  setTimeout(() => { if (id === pending && !ready) statusBox.hidden = false; },200);
  try {
    const url = await media(index);
    if (pending !== id) return;
    video.onloadeddata = () => {
      if (pending !== id) return;
      statusBox.hidden = true;
      ready = true;
      previousLayer = previousReveal = -1;
      visits[index]++;
      compose();
      draw();
      playback(playing);
    };
    video.onerror = () => { if (pending === id) failed(); };
    video.src = url;
  } catch { if (pending === id) failed(); }
}
fields.forEach((b,i) => b.onclick = () => {
  elapsed = i*(hold+wipe);
  priorTime = video.currentTime;
  draw();
});
tabs.forEach((b,i) => b.onclick = () => changeSource(i, preview && inset ? Math.max(0,previousReveal,previousLayer) : 0));
motion.onclick = () => playback(!playing);
// Keep native Space behavior for page scrolling and other players on the homepage.
if (preview) {
  document.addEventListener('keydown', e => {
    if (e.code !== 'Space' || e.altKey || e.metaKey || e.ctrlKey || e.repeat ||
        e.target.closest('a,button,input,select,textarea')) return;
    e.preventDefault();
    playback(!playing);
  });
} else {
  motion.removeAttribute('aria-keyshortcuts');
}
preference.addEventListener('change', () => playback(!preference.matches));
document.addEventListener('visibilitychange', () => playback(playing));
window.addEventListener('resize', layout);
layout();
playback(playing);

// Full homepage starts with RGB. The two inset previews open on the changed layer.
const firstField = preview && inset ? (location.hash === '#response' ? 4 : location.hash === '#rgb' ? 0 : 3) : 0;
const initial = preview && location.hash === '#humancoin' ? 2 : 0;
const near = new IntersectionObserver(entries => {
  if (!entries.some(e => e.isIntersecting)) return;
  near.disconnect();
  if (dataset < 0) changeSource(initial,firstField);
}, {rootMargin:'450px 0px'});
near.observe(wall);
new IntersectionObserver(entries => {
  const entry = entries[entries.length - 1];
  visible = entry.isIntersecting && entry.intersectionRatio >= .25;
  playback(playing);
}, {threshold:[0,.25]}).observe(wall);

// On a fresh deep link the preceding results expand after the browser's
// fragment jump. Re-align during that initial layout only, until user input.
if (!preview && location.hash === '#scaling' &&
    performance.getEntriesByType('navigation')[0]?.type !== 'back_forward') {
  const controller = new AbortController();
  const {signal} = controller;
  function align() {
    if (signal.aborted || location.hash !== '#scaling') return;
    const margin = parseFloat(getComputedStyle(section).scrollMarginTop) || 0;
    if (Math.abs(section.getBoundingClientRect().top - margin) > 2) {
      section.scrollIntoView({behavior:'instant', block:'start'});
    }
  }
  const resize = new ResizeObserver(align);
  resize.observe(document.querySelector('#main'));
  const stop = () => { resize.disconnect(); controller.abort(); };
  for (const event of ['wheel','touchstart','pointerdown','keydown','hashchange','pagehide']) {
    window.addEventListener(event, stop, {passive:true,signal});
  }
  window.addEventListener('load', align, {once:true,signal});
  setTimeout(stop, 5000);
}
