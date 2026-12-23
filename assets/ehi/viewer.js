import { fingerName, jointName, bindSignals } from './signals.js';

const section = document.querySelector('#ehi');
const find = (selector) => section.querySelector(selector);
const stage = find('.ehi-stage');
const canvas = find('canvas');
const video = find('video');
const player = find('.ehi-player');
const timeline = find('.ehi-track input');
const playButton = find('.ehi-play');
const modes = find('.ehi-modes');
const phases = [...section.querySelectorAll('.ehi-phases button')];
const status = find('.ehi-status');
const definitions = find('.ehi-fields');
const fieldNames = ['Pose', 'SIF', 'Contact', 'Response'];
const fieldClasses = ['ehi-field--pose', 'ehi-field--sif', 'ehi-field--contact', 'ehi-field--response'];
const replayNotes = [
  'The model estimates 21 joints and 778 mesh vertices for each hand in camera coordinates.',
  'Arrows point from hand anchors to predicted surface points. The model uses only RGB and camera intrinsics.',
  'Gold marks hand regions with a predicted contact probability of at least 0.5.',
  'Brighter colors show stronger predicted tactile response on a relative scale from 0 to 1.',
];
const visible = fieldNames.map(() => true);
const phaseTimes = [0.25, 0.407, 0.62, 0.86];
const initialPoseTimes = [phaseTimes[2], phaseTimes[0], phaseTimes[1], phaseTimes[2]];
const captions = [
  'As the hands approach, the arrows to the nearest surface shorten.',
  'Gold marks the vertices within 2 mm of the sphere.',
  'The same contact area can carry a stronger tactile response.',
  'Contact fades as the hands move away from the sphere.',
];
const poseCaptions = [
  'The fingers curl as the hands approach the sphere.',
  'The finger joints bend around the sphere.',
  'The hands lift together while the joint angles stay steady.',
  'The fingers extend as the hands move apart.',
];
const graspDuration = 12;
const replayDuration = 18;
const fps = 13;
const frameCount = replayDuration * fps;
let scene;
let ego = false;
let playing = false;
let inView = false;
let scrubbing = false;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
// Each mode autoplays until the visitor chooses a playback state for it.
const playbackChoice = new Map();
let rate = 1;
let position = phaseTimes[0];
let firstPlay = true;
let previousTick = 0;
let scheduled = false;
let frame = 0;
let lastTrace;
let loadingReplay = false;
const updateDetail = bindSignals(section, fieldClasses);

function invalidate() {
  if (!scheduled && scene) {
    scheduled = true;
    requestAnimationFrame(render);
  }
}

function makeLayers() {
  const layers = document.createElement('div');
  layers.className = 'ehi-layers';
  layers.innerHTML =
    '<div class="ehi-layer-head">Select a field<button type="button">Show all</button></div>';
  const all = layers.querySelector('button');
  const rows = [...definitions.children].map((definition, index) => {
    const row = document.createElement('div');
    row.className = 'ehi-layer ' + fieldClasses[index];
    const name = definition.querySelector('dt').lastChild.textContent.trim();
    const label = definition.querySelector('.ehi-symbol').textContent;
    const detail = definition.querySelector('dd').textContent;
    row.innerHTML = `
      <button type="button" class="ehi-isolate" title="Isolate or restore ${name}">
        <em aria-hidden="true">${label}</em>
        <span><b>${name}</b><small>${detail}</small></span>
      </button>
      <button type="button" class="ehi-eye" aria-label="Toggle ${name}" title="Toggle ${name}">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M2 12Q12-3 22 12Q12 27 2 12Z"/><circle cx="12" cy="12" r="3"/>
          <path class="eye-slash" d="m3 3 18 18"/>
        </svg>
      </button>`;
    const isolate = row.querySelector('.ehi-isolate');
    const eye = row.querySelector('.ehi-eye');
    isolate.onclick = () => {
      const restore = visible[index] && visible.filter(Boolean).length === 1;
      visible.fill(restore);
      visible[index] = true;
      // Give each field a legible first view until the visitor takes control of time.
      if (firstPlay && !ego) position = restore ? phaseTimes[2] : initialPoseTimes[index];
      refresh();
    };
    eye.onclick = () => {
      visible[index] = !visible[index];
      refresh();
    };
    layers.append(row);
    return { row, isolate, eye };
  });

  function refresh() {
    const count = visible.filter(Boolean).length;
    section.classList.toggle('show-sif', visible[1]);
    section.classList.toggle('pose-only', count === 1 && visible[0]);
    all.disabled = count === visible.length;
    rows.forEach(({ row, isolate, eye }, index) => {
      row.classList.toggle('is-off', !visible[index]);
      isolate.setAttribute('aria-pressed', count === 1 && visible[index]);
      eye.setAttribute('aria-pressed', visible[index]);
      eye.querySelector('.eye-slash').style.display = visible[index] ? 'none' : '';
    });
    invalidate();
  }
  all.onclick = () => {
    visible.fill(true);
    if (firstPlay && !ego) position = phaseTimes[2];
    refresh();
  };
  definitions.replaceWith(layers);
  refresh();
  return layers;
}

const pin = find('.ehi-pin');
const point = find('.ehi-point');
const stat = find('.ehi-stat');
function updateProbe(probe) {
  const x = probe?.x + canvas.offsetLeft;
  const y = probe?.y + canvas.offsetTop;
  const inside = x >= 0 && y >= 0 && x <= stage.clientWidth && y <= stage.clientHeight;
  point.hidden = !inside;
  pin.hidden = !ego || !inside;
  if (!ego) {
    const focus = visible.filter(Boolean).length === 1 ? visible.indexOf(true) : -1;
    updateDetail(probe, position, focus, x, y, inside, visible);
  }
  if (!inside) return;
  point.style.left = x + 'px';
  point.style.top = y + 'px';
  if (!ego) return;
  pin.style.left = Math.min(stage.clientWidth - 202, Math.max(4, x - 99)) + 'px';
  pin.style.top = (y > 122 ? y - 112 : y + 14) + 'px';
  if (lastTrace !== probe.trace) {
    lastTrace = probe.trace;
    pin.querySelector('strong').textContent = (probe.h === 0 ? 'Left' : 'Right') + ' · Vertex ' + probe.i;
    pin.querySelector('.response-trace').setAttribute('d', lastTrace.path);
    pin.querySelector('.contact-trace').setAttribute('d', lastTrace.bar);
  }
  const needle = (180 * frame) / (frameCount - 1);
  pin.querySelector('.trace-time').setAttribute('transform', 'translate(' + needle + ',0)');
  pin.querySelector('small').textContent = `Contact ${probe.c} · Response ${probe.strength.toFixed(2)}`;
}

function updateStat(sample) {
  updateProbe(sample.probe);
  if (!ego) {
    stat.hidden = true;
    return;
  }
  const focus = visible[2] ? 2 : visible.indexOf(true);
  stat.hidden = focus === -1 || !pin.hidden;
  if (stat.hidden) return;
  const values = [
    '21 joints / hand',
    sample.closest.toFixed(1) + ' mm min. vector',
    sample.count + ' vertices',
    sample.peak.toFixed(2) + ' peak',
  ];
  stat.className = 'ehi-stat ' + fieldClasses[focus];
  stat.classList.toggle('heat', focus === 3);
  const bend = sample.replayBend;
  stat.querySelector('span').textContent = bend
    ? fingerName(bend.base) + ' · ' + jointName(bend.base)
    : fieldNames[focus];
  if (bend) values[0] = bend.angle.toFixed(1) + '° bend';
  stat.querySelector('strong').textContent = values[focus];
}

function timeLabel(seconds) {
  return '0:' + String(Math.floor(seconds)).padStart(2, '0');
}

function render(now) {
  scheduled = false;
  if (playing && !ego) {
    const seconds = previousTick ? (now - previousTick) / 1000 : 0;
    previousTick = now;
    position = (position + (seconds * rate) / graspDuration) % 1;
    invalidate();
  }
  const phase = position < 0.345 ? 0 : position < 0.5 ? 1 : position < 0.75 ? 2 : 3;
  const sample = scene.draw(position, ego, frame, visible);
  if (sample) updateStat(sample);
  const duration = ego ? replayDuration : graspDuration;
  const counter = timeLabel(position * duration) + ' / ' + timeLabel(duration);
  const clock = find('.ehi-time span');
  if (clock.textContent !== counter) {
    clock.textContent = counter;
    timeline.setAttribute('aria-valuetext', counter);
  }
  timeline.value = Math.round(position * timeline.max);
  timeline.style.setProperty('--progress', position * 100 + '%');
  const caption = find('.ehi-caption p');
  const poseOnly = section.classList.contains('pose-only');
  const guide = find('.ehi-guide');
  const hint = ego
    ? poseOnly
      ? 'Rotate · Select a finger'
      : 'Rotate · Select a vertex'
    : poseOnly
      ? 'Drag to rotate · Select a finger'
      : 'Drag to rotate · Select a vertex to trace touch';
  if (guide.textContent !== hint) guide.textContent = hint;
  let message = (poseOnly ? poseCaptions : captions)[phase];
  if (ego) {
    const guideOn = objectButton.getAttribute('aria-pressed') === 'true';
    if (visible.filter(Boolean).length === 1) {
      message = replayNotes[visible.indexOf(true)] + (guideOn ? ' Objects are illustrative.' : '');
    } else {
      const extras = guideOn ? 'Objects and forearms' : 'Forearms';
      message = `Open-AoE · Predicted hands with a refined left index finger. ${extras} are illustrative.`;
    }
  } else if (caption.textContent !== message) {
    phases.forEach((button, i) => button.setAttribute('aria-current', i === phase ? 'step' : 'false'));
  }
  if (caption.textContent !== message) caption.textContent = message;
}

function setPlayback(active) {
  playbackChoice.set(ego, active);
  syncPlayback();
}

function syncPlayback() {
  const requested = playbackChoice.get(ego) ?? !reducedMotion.matches;
  playing = requested && inView && !document.hidden && !stage.hidden && !scrubbing;
  if (playing && firstPlay) seek(0);
  previousTick = 0;
  playButton.setAttribute(
    'aria-label',
    (playing ? 'Pause ' : 'Play ') + (ego ? 'predictions' : 'interaction'),
  );
  playButton
    .querySelector('path')
    .setAttribute('d', playing ? 'M5 4h5v16H5zM14 4h5v16h-5z' : 'M7 4 20 12 7 20Z');
  if (playing && ego) {
    video.play().catch((error) => {
      if (ego && playing && error.name !== 'AbortError') {
        setPlayback(false);
        status.textContent = 'Video playback unavailable. Use the timeline to inspect the predictions.';
      }
    });
  } else {
    video.pause();
  }
  invalidate();
}

function syncFrame(seconds) {
  position = seconds / replayDuration;
  frame = Math.min(frameCount - 1, Math.floor(seconds * fps + 0.0001));
  invalidate();
}

function seek(value) {
  firstPlay = false;
  if (ego) {
    video.currentTime = Math.min(replayDuration - 0.001, value * replayDuration);
    syncFrame(video.currentTime);
  } else {
    position = value;
    invalidate();
  }
}

function bindPlayback() {
  playButton.onclick = () => {
    if (!playing && position >= 0.999) seek(0);
    setPlayback(!playing);
  };
  phases.forEach((button, index) => {
    button.onclick = () => {
      setPlayback(false);
      seek(phaseTimes[index]);
    };
  });
  timeline.oninput = () => {
    if (!scrubbing) {
      scrubbing = true;
      syncPlayback();
    }
    seek(timeline.valueAsNumber / timeline.max);
  };
  timeline.onchange = () => {
    scrubbing = false;
    syncPlayback();
  };
  const speed = find('.ehi-time button');
  speed.onclick = () => {
    rate = rate === 1 ? 1.5 : rate === 1.5 ? 0.5 : 1;
    video.playbackRate = rate;
    speed.textContent = rate + '×';
  };
  video.onseeked = () => {
    if (ego) syncFrame(video.currentTime);
  };
  if (video.requestVideoFrameCallback) {
    const onFrame = (_, metadata) => {
      if (ego && playing && !video.seeking) syncFrame(metadata.mediaTime);
      video.requestVideoFrameCallback(onFrame);
    };
    video.requestVideoFrameCallback(onFrame);
  } else {
    video.ontimeupdate = () => {
      if (ego) syncFrame(video.currentTime);
    };
  }
  new IntersectionObserver((entries) => {
    inView = entries.at(-1).isIntersecting;
    syncPlayback();
  }).observe(stage);
  document.addEventListener('visibilitychange', syncPlayback);
  reducedMotion.addEventListener('change', syncPlayback);
}

// Hand focus is a camera choice only. Keep time, playback and layers intact.
const handViews = document.createElement('div');
handViews.className = 'ehi-hand-views';
handViews.setAttribute('role', 'group');
handViews.setAttribute('aria-label', 'Hands in view');
const handButtons = ['Both hands', 'Left', 'Right'].map((title, index) => {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = title;
  button.onclick = () => {
    if (!ego) return;
    handButtons.forEach((item, k) => item.setAttribute('aria-pressed', k === index));
    scene.focusHand(index - 1);
  };
  handViews.append(button);
  return button;
});
const objectButton = document.createElement('button');
objectButton.className = 'ehi-object-guide';
objectButton.type = 'button';
objectButton.textContent = 'Object guide';
objectButton.setAttribute('aria-pressed', 'true');
objectButton.title = 'Illustrative pod and beans fitted to predicted hand contact. Toggle to compare.';
objectButton.onclick = () => {
  const show = objectButton.getAttribute('aria-pressed') !== 'true';
  objectButton.setAttribute('aria-pressed', show);
  scene.showGuide(show);
};
const replayTools = document.createElement('div');
replayTools.className = 'ehi-replay-options';
replayTools.append(objectButton);
function setDisplay() {
  if (ego) {
    handButtons.forEach((item, k) => item.setAttribute('aria-pressed', k === 0));
    stage.append(handViews, replayTools);
  } else {
    handViews.remove();
    replayTools.remove();
  }
  find('.ehi-detail').hidden = ego;
  find('.ehi-leader').toggleAttribute('hidden', ego);
  find('.ehi-traces').hidden = ego;
  find('.ehi-caption span').textContent = ego ? 'Model replay' : 'Simulated grasp';
}

async function switchMode(useVideo) {
  if (loadingReplay && !useVideo) {
    loadingReplay = false;
    return;
  }
  if (ego === useVideo) return;
  const egoButton = find('[data-mode=ego]');
  status.textContent = '';
  if (useVideo) {
    loadingReplay = true;
    egoButton.disabled = true;
    egoButton.setAttribute('aria-busy', 'true');
    try {
      if (!video.src || video.error) video.src = new URL('./ego.mp4', import.meta.url);
      await scene.loadEgo();
      if (!loadingReplay || !section.classList.contains('is-interactive')) return;
    } catch {
      if (loadingReplay) status.textContent = 'Prediction data unavailable. Select Ego to EHI to retry.';
      return;
    } finally {
      loadingReplay = false;
      egoButton.disabled = false;
      egoButton.removeAttribute('aria-busy');
    }
  }
  ego = useVideo;
  section.classList.toggle('is-replay', ego);
  find('.ehi-input').hidden = !ego;
  find('.ehi-phases').hidden = ego;
  setDisplay();
  find('[data-mode=grasp]').setAttribute('aria-pressed', !ego);
  egoButton.setAttribute('aria-pressed', ego);
  scene.reset(ego);
  seek(ego ? 0 : phaseTimes[0]);
  firstPlay = !ego;
  // The layout changes when the RGB panel opens. Use the current bounds,
  // as an observer notification can still refer to the preceding layout.
  const bounds = stage.getBoundingClientRect();
  inView = bounds.bottom > 0 && bounds.top < innerHeight;
  scrubbing = false;
  syncPlayback();
}

async function initialize() {
  try {
    const { createScene } = await import('./scene.js');
    scene = await createScene(canvas, find('.ehi-lens canvas'), invalidate);
  } catch {
    status.textContent = '3D view unavailable. Select the paper figure to enlarge it.';
    return;
  }
  const layers = makeLayers();
  section.classList.add('is-interactive');
  find('.ehi-paper span').hidden = false;
  modes.hidden = stage.hidden = player.hidden = false;
  setDisplay();
  find('.ehi-vertex').onclick = scene.resetVertex;
  find('[data-mode=grasp]').onclick = () => switchMode(false);
  find('[data-mode=ego]').onclick = () => switchMode(true);
  find('[data-camera=reset]').onclick = () => scene.reset(ego);
  find('[data-camera=in]').onclick = () => scene.zoomBy(1.18);
  find('[data-camera=out]').onclick = () => scene.zoomBy(1 / 1.18);
  canvas.addEventListener(
    'webglcontextlost',
    () => {
      setPlayback(false);
      section.classList.remove('is-interactive', 'is-replay');
      modes.hidden = stage.hidden = player.hidden = find('.ehi-input').hidden = true;
      find('.ehi-paper span').hidden = true;
      layers.replaceWith(definitions);
      status.textContent = '3D view interrupted. Reload the page to try again.';
    },
    { once: true },
  );
  bindPlayback();
  scene.reset(false);
  invalidate();
}

const loader = new IntersectionObserver(
  ([entry]) => {
    if (entry.isIntersecting) {
      loader.disconnect();
      initialize();
    }
  },
  { rootMargin: '650px' },
);
loader.observe(section);

// Optional deep link from a synchronized prediction sample in Results.
document.addEventListener('inspect-frame',async ({detail})=>{
  location.hash='ehi';
  section.scrollIntoView({block:'start'});
  for(let i=0;!scene && i<100;i++)await new Promise(r=>setTimeout(r,50));
  if(!scene)return;
  await switchMode(true);
  if (!ego) return;
  setPlayback(false);
  seek((detail+.01)/frameCount);
});
