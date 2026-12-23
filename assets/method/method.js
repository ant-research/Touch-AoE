import {setupContrast} from './contrast.js';

const root = document.querySelector('#method');
const find = selector => root.querySelector(selector);
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const svgNode = (name, attrs = {}) => {
  const el = document.createElementNS('http://www.w3.org/2000/svg', name);
  for (const [key,value] of Object.entries(attrs)) el.setAttribute(key, value);
  return el;
};

// The atlas holds ARCTIC notebook frames 63–182 in source order at 30 Hz.
// Freeze the selected causal window for inspection without launching four players.
const rgb = find('.rgb-window');
const frames = [...rgb.querySelectorAll('.frame-stack span')];
let visible = false, expanded = false, pinned = false, timer, frame = 58;
function drawFrames() {
  frames.forEach((tile,i) => {
    const n = frame - 3 + i;
    tile.style.backgroundPosition = (n % 12) * 100 / 11 + '% ' + Math.floor(n / 12) * 100 / 9 + '%';
  });
}
function animateFrames() {
  clearInterval(timer);
  if (visible && !expanded && !motion.matches && !document.hidden) {
    timer = setInterval(() => {
      frame = frame === 119 ? 3 : frame + 1;
      drawFrames();
    }, 1000 / 30);
  }
}
function inspect(open) {
  expanded = open;
  rgb.setAttribute('aria-expanded', String(open));
  animateFrames();
}
drawFrames();
new IntersectionObserver(([entry]) => {
  visible = entry.isIntersecting;
  animateFrames();
}).observe(rgb);
document.addEventListener('visibilitychange', animateFrames);
motion.addEventListener('change', animateFrames);
rgb.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') inspect(true); });
rgb.addEventListener('pointerleave', () => { if (!pinned) inspect(false); });
rgb.addEventListener('click', () => { pinned = !pinned; inspect(pinned); });
rgb.addEventListener('keydown', e => {
  if (e.key === 'Escape') { pinned = false; inspect(false); }
});

const model = find('.architecture');
const links = find('.model-links');
const note = find('.model-note');
const intro = note.textContent;
const options = [...model.querySelectorAll('[data-explain]')];
let selected;
function explain(button) {
  model.dataset.path = !button ? '' : button.matches('.camera-input') ? 'camera' :
    button.closest('.geometry') ? 'geometry' : 'surface';
  note.textContent = button?.dataset.explain ?? intro;
  if (button?.matches('.ehi-field--sif')) {
    const vector = document.createElement('span');
    vector.className = 'sif-vector';
    vector.textContent = 'Anchor ⟶ Endpoint';
    note.prepend(vector);
  }
}
for (const button of options) {
  button.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') explain(button); });
  button.addEventListener('pointerleave', () => explain(selected));
  button.addEventListener('focus', () => explain(button));
  button.addEventListener('blur', () => explain(selected));
  button.addEventListener('click', () => {
    selected = selected === button ? null : button;
    for (const other of options) other.setAttribute('aria-pressed', String(selected === other));
    explain(selected);
  });
}

// Connect the actual text and media bounds in either layout.
function drawModel() {
  const vertical = matchMedia('(max-width:860px)').matches;
  const bounds = model.getBoundingClientRect();
  const point = (selector, out) => {
    const box = find(selector).getBoundingClientRect();
    const x = box.left - bounds.left, y = box.top - bounds.top;
    return vertical ? [x + box.width / 2,y + (out ? box.height + 5 : -5)] :
      [x + (out ? box.width + 6 : -6), y + box.height / 2];
  };
  links.replaceChildren();
  function connect(from,to,kind) {
    const [x,y] = point(from,true), [u,v] = point(to,false);
    const a = (x + u) / 2, b = (y + v) / 2;
    const d = vertical ? 'M'+x+' '+y+' C'+x+' '+b+' '+u+' '+b+' '+u+' '+v :
      'M'+x+' '+y+' C'+a+' '+y+' '+a+' '+v+' '+u+' '+v;
    const g = svgNode('g',{class:kind});
    g.append(svgNode('path',{d,opacity:.45}),svgNode('path',{d,pathLength:100,class:'pulse'}),
      svgNode('circle',{cx:u,cy:v,r:2.3}));
    links.append(g);
  }
  for (const [source,encoder,route] of [['.rgb-window','.visual-encoder','visual-route'],['.camera-input','.calibration','camera-route']]) {
    connect(source,encoder,route);
    connect(encoder,'.temporal',route);
  }
  for (const branch of ['geometry','surface']) {
    connect('.temporal','.decoder.'+branch,branch);
    connect('.decoder.'+branch,'.outputs.'+branch,branch);
  }
}
new ResizeObserver(drawModel).observe(model);
document.fonts.ready.then(drawModel);

const region = find('#hand-region');
region.add(new Option('Palm',0));
for (const finger of ['Thumb','Index','Middle','Ring','Little']) {
  for (const part of ['base','middle','tip']) {
    region.add(new Option(finger+' · '+part, region.length));
  }
}
region.value = '6';
setupContrast(find('.contrast-stage'), motion);

const canvas = find('.region-view canvas');
const loadHand = new IntersectionObserver(async ([entry]) => {
  if (!entry.isIntersecting) return;
  loadHand.disconnect();
  try {
    const {drawHand} = await import('./regions.js');
    await drawHand(canvas,region);
  } catch {
    canvas.hidden = true;
    find('.region-view span').textContent = 'Select one of 16 regions';
  }
},{rootMargin:'600px'});
loadHand.observe(canvas);
