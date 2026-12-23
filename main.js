'use strict';

document.documentElement.classList.add('js');

/* ---------- helpers ---------- */
const $  = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

/* ---------- shared section navigation and reading progress ---------- */
{
  const doc = document.documentElement;
  const nav = $('#nav');
  const chapters = $('.chapters');
  const toggle = $('.chapter-toggle', chapters);
  const home = $('.chapter-home', chapters);
  const list = $('.chapter-links', chapters);
  const links = $$('.nav-links a').map(source => {
    const link = source.cloneNode(false);
    const label = document.createElement('span');
    label.textContent = source.textContent;
    link.append(label);
    list.append(link);
    return link;
  });
  const sections = links.map(link => $(link.hash));
  const ehi = $('#ehi');
  const touch = matchMedia('(hover: none), (pointer: coarse)');
  let current;
  let compact;
  let step;
  chapters.hidden = false;

  function closeMenu() {
    toggle.setAttribute('aria-expanded', 'false');
  }
  toggle.addEventListener('click', () => {
    toggle.setAttribute('aria-expanded', String(toggle.getAttribute('aria-expanded') !== 'true'));
  });
  list.addEventListener('click', closeMenu);
  chapters.addEventListener('keydown', event => {
    if (event.key === 'Escape' && compact) {
      closeMenu();
      toggle.focus({preventScroll:true});
    }
  });
  chapters.addEventListener('focusout', event => {
    if (!chapters.contains(event.relatedTarget)) closeMenu();
  });
  document.addEventListener('pointerdown', event => {
    if (!chapters.contains(event.target)) closeMenu();
  });

  function updateNavigation() {
    const height = doc.clientHeight;
    const remaining = doc.scrollHeight - height - scrollY;
    const boxes = sections.map(section => section.getBoundingClientRect());
    // Short sections, including Citation, must still be reachable at the end.
    const starts = boxes.map(box => box.top - Math.min(height * .35, box.height / 2));
    const last = starts.length - 1;
    starts[last] = Math.min(starts[last], remaining - Math.min(120, height * .15));
    const index = starts.findLastIndex(start => start <= 0);
    nav.classList.toggle('has-scrolled', scrollY > 8);
    if (index !== current) {
      current = index;
      nav.inert = index >= 0;
      chapters.inert = index < 0;
      if (index < 0) return closeMenu();
      links.forEach((link,i) => {
        if (i === index) link.setAttribute('aria-current','location');
        else link.removeAttribute('aria-current');
      });
      const number = n => String(n).padStart(2, '0');
      $('.chapter-count', toggle).textContent = number(index + 1) + ' / ' + number(links.length);
      $('.chapter-name', toggle).textContent = links[index].textContent;
      toggle.setAttribute('aria-label', 'Chapters, current section: ' + links[index].textContent);
      chapters.style.setProperty('--chapter', index);
    }
    if (index < 0) return;
    const end = starts[index + 1] ?? remaining;
    const fraction = remaining <= 1 ? 1 : -starts[index] / (end - starts[index]);
    chapters.style.setProperty('--read', (.2 + .8 * fraction).toFixed(3));

    // A section boundary can run straight through the rail.
    if (!compact) {
      const darkEhi = ehi.classList.contains('is-interactive');
      const darkAt = y => y < boxes[0].top || y >= boxes.at(-1).top ||
        (darkEhi && y >= boxes[1].top && y < boxes[1].bottom);
      const first = (height - (links.length - 1) * step) / 2;
      home.classList.toggle('dark', darkAt(first - step));
      links.forEach((link,i) => link.classList.toggle('dark', darkAt(first + i * step)));
    }
  }

  function layoutNavigation() {
    const wrap = $('.wrap', sections[0]);
    const gutter = wrap.getBoundingClientRect().left + parseFloat(getComputedStyle(wrap).paddingLeft);
    compact = touch.matches || gutter < 60 || doc.clientHeight < 340;
    chapters.classList.toggle('compact', compact);
    chapters.classList.toggle('rail', !compact);
    chapters.classList.toggle('slim', !compact && gutter < 118);
    step = links[0].offsetHeight;
    closeMenu();
    updateNavigation();
  }
  // The 3D scene can replace its placeholder either before or after scrollend.
  // Only correct a jump if the reader is still at the original destination.
  let pendingJump;
  document.addEventListener('click', event => {
    pendingJump = null;
    const link = event.target.closest('a[href^="#"]');
    if (!link?.hash || event.ctrlKey || event.metaKey || ehi.classList.contains('is-interactive')) return;
    const target = document.getElementById(link.hash.slice(1));
    if (!target || !target.closest('#benchmark, #method, #results')) return;
    const margin = parseFloat(getComputedStyle(target).scrollMarginTop);
    pendingJump = {target, margin, destination:scrollY + target.getBoundingClientRect().top - margin};
  });
  function settleJump() {
    if (!pendingJump || !ehi.classList.contains('is-interactive')) return;
    const {target, margin, destination} = pendingJump;
    if (location.hash !== '#' + target.id || Math.abs(scrollY - destination) > 2) return;
    pendingJump = null;
    if (Math.abs(target.getBoundingClientRect().top - margin) > 2) {
      target.scrollIntoView({behavior:'instant'});
    }
  }
  document.addEventListener('scrollend', settleJump);
  new ResizeObserver(() => {
    settleJump();
    updateNavigation();
  }).observe($('#main'));
  touch.addEventListener('change', layoutNavigation);
  addEventListener('scroll', updateNavigation, {passive:true});
  addEventListener('resize', layoutNavigation);
  layoutNavigation();
}

/* ---------- scroll reveal ---------- */
const revealIO = new IntersectionObserver(entries => {
  entries.forEach(e => {
    if (!e.isIntersecting) return;
    e.target.classList.add('in');
    revealIO.unobserve(e.target);
  });
}, { threshold: .12, rootMargin: '0px 0px -6% 0px' });
$$('.reveal').forEach(el => revealIO.observe(el));

/* ---------- Figure 1 explorer ---------- */
{
  const topics = $('.ov-topics');
  const items = $$('.ov-topic', topics);
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const stacked = matchMedia('(max-width: 650px)');
  const demo = $('video', topics);
  let visible = false;
  let hoverTimer;

  function playIllustration() {
    if (visible && !document.hidden && !motion.matches && topics.dataset.active !== 'interface') {
      demo.play().catch(() => {});
    } else demo.pause();
  }
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    playIllustration();
  }).observe(demo);
  motion.addEventListener('change', playIllustration);
  document.addEventListener('visibilitychange', playIllustration);

  function display(active) {
    clearTimeout(hoverTimer);
    if (active) topics.dataset.active = active.dataset.topic;
    else delete topics.dataset.active;
    items.forEach(item => {
      const open = item === active;
      item.classList.toggle('ov-open', open);
      $('.ov-toggle', item).setAttribute('aria-expanded', String(open));
      $('.ov-panel', item).setAttribute('aria-hidden', String(!open));
    });
    playIllustration();
  }
  function reset() {
    display(null);
  }
  items.forEach(item => {
    const button = $('.ov-toggle', item);
    // Only the heading and illustration initiate a slide. Moving across the
    // link row keeps the current layout, even when targeting a compact column.
    button.addEventListener('pointerenter', e => {
      if (e.pointerType !== 'mouse' || innerWidth < 850) return;
      clearTimeout(hoverTimer);
      hoverTimer = setTimeout(() => display(item), 150);
    });
    button.addEventListener('pointerleave', () => clearTimeout(hoverTimer));
    button.addEventListener('click', () => {
      display(item.classList.contains('ov-open') ? null : item);
    });
  });
  // In the stacked layout closing a panel changes every anchor's scroll position.
  // Keep it open during navigation until the reader toggles a panel or presses Escape.
  topics.addEventListener('pointerenter', () => clearTimeout(hoverTimer));
  topics.addEventListener('pointerleave', e => {
    if (stacked.matches || e.pointerType !== 'mouse') return;
    clearTimeout(hoverTimer);
    hoverTimer = setTimeout(reset, 140);
  });
  document.addEventListener('click', e => {
    if (stacked.matches || !topics.hasAttribute('data-active')) return;
    if (!topics.contains(e.target) || e.target.closest('a')) reset();
  });
  topics.addEventListener('focusout', e => {
    if (!stacked.matches && e.relatedTarget && !topics.contains(e.relatedTarget)) reset();
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') reset();
  });
}

/* Public datasets and the EHI fields they observe. */
{
  const section = $('#benchmark');
  const flow = $('.bm-flow', section);
  const diagram = $('.bm-paths', flow);
  const fields = $$('.bm-fields button', flow);
  const sources = $$('.bm-sources', flow);
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const root = 'assets/video/benchmark/public/';
  const dialog = $('.bm-dialog', section);
  const sourceRows = new Map($$('.bm-rows button', flow).map(b => [b.dataset.source, b]));
  let pinned = null;

  // Each family converges once, then branches to its observed fields.
  // All endpoints come from the rendered labels, including at browser zoom.
  // A curve, its two tapered edges and the passing highlight share endpoints.
  // Keep the held-out paths dashed, without a training pulse.
  function stream(track, key, start, c1, c2, end, spread, delay, kind = '') {
    const d = 'M'+start+' C'+c1+' '+c2+' '+end;
    const line = '<path class="bm-line" d="'+d+'"/>';
    let body = line;
    if (kind !== 'held') {
      // Offset across the curve, including the steep outer streams on tablets.
      const dx = end[0]-start[0], dy = end[1]-start[1];
      const scale = spread/Math.max(1,Math.hypot(dx,dy));
      const offset = ([x,y],n) => [x-dy*scale*n, y+dx*scale*n];
      const ribbon = 'M'+start+' C'+offset(c1,-.65)+' '+offset(c2,-1)+' '+end+
        ' C'+offset(c2,1)+' '+offset(c1,.65)+' '+start+' Z';
      body = '<path class="bm-ribbon" d="'+ribbon+'"/>'+line+
        '<path class="bm-pulse" pathLength="1" d="'+d+'" style="--delay:'+delay+'s"/>';
    }
    return '<g class="bm-wire '+kind+'" data-track="'+track+'" '+key+'>'+body+'</g>';
  }

  function drawFlow() {
    const rect = flow.getBoundingClientRect();
    const compact = !$('.bm-rows', flow).offsetWidth;
    const labels = $('.bm-fields', flow).getBoundingClientRect();
    const paths = [];
    for (const group of sources) {
      const {track} = group.dataset;
      const left = track === 'geometry';
      const side = left ? 1 : -1;
      const box = group.getBoundingClientRect();
      const edge = (left ? labels.left : labels.right) - rect.left;
      const x = (compact ? (box.left + box.right)/2 : left ? box.right : box.left) - rect.left;
      const jx = compact ? x : edge - side * Math.min(52, Math.abs(x-edge)*.32);
      const jy = (compact ? box.bottom+6 : left ? labels.top-24 : labels.bottom+24) - rect.top;
      const joint = [jx,jy];
      if (!compact) {
        const rows = $$('.bm-rows button', group);
        rows.forEach((row,i) => {
          const dot = $('i',row).getBoundingClientRect();
          const sx = dot.left+dot.width/2-rect.left, sy = dot.top+dot.height/2-rect.top;
          const dx = jx-sx;
          const bend = Math.min(22, Math.abs(dx)*.16);
          paths.push(stream(track,'data-source="'+row.dataset.source+'"',[sx,sy],
            [sx+dx*.42,sy],[jx-dx*.46,jy+side*bend],joint,Math.min(8,Math.abs(dx)*.075),
            i*.19+(left ? 0 : .5),row.hasAttribute('data-ood') ? 'held' : ''));
        });
      }
      for (const field of fields) {
        if (!field.dataset.from.includes(track)) continue;
        const target = field.getBoundingClientRect();
        const tx = target.left+target.width/2-rect.left + (compact && field.dataset.field==='contact' ? -side*4 : 0);
        const ty = (left || compact ? target.top-7 : target.bottom+7)-rect.top;
        const dx = tx-jx;
        const c1 = compact ? [jx,jy+25] : [jx+dx*.44,jy-side*Math.min(48,Math.abs(dx)*.18)];
        const c2 = compact ? [tx,ty-24] : [tx,ty-side*Math.min(62,Math.abs(dx)*.5)];
        const key = 'data-field="'+field.dataset.field+'"';
        paths.push(stream(track,key,joint,c1,c2,[tx,ty],compact ? 3 : Math.min(15,Math.abs(dx)*.13),
          (compact ? 0 : 1.9) + Math.abs(dx)/460,'branch'));
        paths.push('<circle data-track="'+track+'" '+key+' cx="'+tx+'" cy="'+ty+'" r="3"/>');
      }
      paths.push('<circle data-track="'+track+'" cx="'+jx+'" cy="'+jy+'" r="3.5" class="bm-joint"/>');
    }
    diagram.innerHTML = paths.join('');
    highlight(pinned);
  }

  function highlight(item) {
    const source = item?.dataset.source;
    const field = item?.dataset.field;
    const families = item?.dataset.from || item?.closest('.bm-sources').dataset.track;
    for (const node of [...sources, ...$$('.bm-wire, circle', diagram)]) {
      const data = node.dataset;
      const compatible = !item || families.includes(data.track);
      const related = compatible && (!source || !data.source || source===data.source)
        && (!field || !data.field || field===data.field);
      node.classList.toggle('bm-muted', !related);
      node.classList.toggle('bm-lit', Boolean(item && related));
      if (data.source) {
        node.classList.toggle('bm-current', sourceRows.get(data.source).getAttribute('aria-pressed')==='true');
      }
    }
    for (const button of fields) {
      button.classList.toggle('bm-muted', Boolean(item && (field ? item!==button : !button.dataset.from.includes(families))));
      button.setAttribute('aria-pressed', String(button===pinned));
    }
  }
  for (const button of $$('button',flow)) {
    button.addEventListener('pointerenter', e => { if(e.pointerType==='mouse') highlight(button); });
    button.addEventListener('pointerleave', () => highlight(pinned));
    button.addEventListener('focus', () => highlight(button));
    button.addEventListener('blur', () => highlight(pinned));
    if (button.dataset.field) button.onclick = () => {
      pinned = pinned === button ? null : button;
      highlight(pinned);
    };
  }
  flow.addEventListener('keydown', e => {
    if (e.key==='Escape') { pinned=null; highlight(null); }
  });
  new ResizeObserver(drawFlow).observe(flow);
  document.fonts.ready.then(drawFlow);
  new IntersectionObserver(([entry]) => {
    flow.classList.toggle('bm-visible', entry.isIntersecting);
  }).observe(flow);

  const notes = {
    hocap: 'This overlay shows SIF only.',
    hot3d: 'Contact counts only. No spatial contact map.',
    hrdexdb: 'The trace covers the annotated hand only.',
    show3d: 'Monochrome camera. Gaps mark missing labels.',
    oakink2: 'Held out · Frames shown in sample order.',
    opentouch: 'Held out · Only the right glove was recorded.'
  };

  // A separate player, selection, timeline and play intention for each family.
  function createPlayer(slot) {
    const family = slot.dataset.track;
    const tactile = family === 'tactile';
    const group = sources.find(s=>s.dataset.track===family);
    const choices = $$('.bm-rows button', group);
    slot.append($('#bm-player').content.cloneNode(true));
    const view = $('.bm-view', slot);
    const frame = $('.bm-frame', view);
    const clip = $('video', frame);
    const pair = $('canvas', frame);
    const ctx = pair.getContext('2d');
    const trace = $('.bm-trace', view);
    const seek = $('input', trace);
    const play = $('.bm-play', view);
    const zoom = $('.bm-zoom', view);
    const modes = $$('.bm-switch button', view);
    const picker = $('.bm-picker select', view);
    const title = tactile ? 'Tactile' : 'Geometry';
    view.dataset.track = family;
    view.setAttribute('aria-label',title+' example');
    picker.setAttribute('aria-label',title+' dataset');
    $('.bm-picker span',view).textContent = title;
    let selected, stats = [], visible = false, wantsPlay = !motion.matches;
    let tickID, pending, scrubbing = false, lastFrame = -1;

    // Geometry assets stack registered views. Draw both from one decoded frame
    // so the input and overlay cannot drift, even when scrubbing or looping.
    function drawPair() {
      if (pair.hidden || clip.readyState < 2) return;
      const w = clip.videoWidth, h = clip.videoHeight / Number(frame.dataset.views);
      ctx.drawImage(clip,0,h,w,h,0,0,640,360);
      ctx.drawImage(clip,0,0,w,h,640,0,640,360);
    }
    function indicator(color, label, cls = '') {
      return '<span><i class="' + cls + '" style="--key:' + color + '"></i>' + label + '</span>';
    }
    function layer(mode) {
      const id = selected.dataset.source;
      const headers = $('.bm-labels',view);
      const compare = mode === 'pair';
      const contact = mode === (tactile ? '1' : '2');
      const label = modes.find(b=>b.dataset.layer===mode).textContent;
      frame.dataset.layer = mode;
      pair.hidden = !compare;
      drawPair();
      headers.hidden = !tactile && !contact && !compare;
      headers.classList.toggle('narrow',id === 'egotac_sc');
      headers.firstElementChild.textContent = contact && !tactile ? 'Palms' : 'Ego video';
      headers.lastElementChild.textContent = tactile ? 'Palm maps' : compare ? modes[1].textContent : 'Backs of hands';
      modes.forEach(b=>b.setAttribute('aria-pressed', String(b.dataset.layer===mode)));
      const legend = $('.bm-key',view);
      if (tactile || contact) {
        legend.innerHTML = indicator('#4c6174','Unobserved') + indicator('#b7d5e4',contact ? 'No contact' : 'Zero') +
          (contact ? indicator('#1bbda0','Contact') : indicator('none','Response · low to high','heat'));
      } else if (mode === '1') {
        legend.textContent = 'Camera view without annotations';
      } else {
        const hot = id === 'hot3d';
        legend.innerHTML = (id === 'hocap' ? '' : indicator('#229fbd','Left hand') +
          indicator(hot ? '#ed9638' : '#b4559b','Right hand')) + indicator(hot ? '#e5ba23' : '#099777','SIF');
      }
      $('.bm-caption',view).textContent = id==='hocap' && !compare && mode!=='0' ? '' : notes[id] || '';
      clip.setAttribute('aria-label', $('span',selected).textContent + ' · ' + label);
    }
    function track(values) {
      stats = values;
      lastFrame = -1;
      seek.max = Math.max(0, stats.length - 1);
      seek.disabled = !stats.length;
      const peak = Math.max(1, ...values.map(v => v[0]));
      let line = '', fill = '', open = false;
      values.forEach(([count,valid],i) => {
        if (!valid) return;
        const x = (500*i/(values.length-1)).toFixed(2);
        const y = (28-26*count/peak).toFixed(2);
        line += (open ? 'L' : 'M') + x + ' ' + y;
        fill += (open ? 'L' : 'M' + x + ' 30L') + x + ' ' + y;
        open = Boolean(values[i+1]?.[1]);
        if (!open) fill += 'L' + x + ' 30Z';
      });
      const paths = $$('path',trace);
      paths[0].setAttribute('d',fill);
      paths[1].setAttribute('d',line);
      time(clip.currentTime);
    }
    function time(seconds) {
      const i = Math.floor(seconds*30 + 1e-5);
      if (i === lastFrame) return;
      lastFrame = i;
      drawPair();
      const [count,valid] = stats[Math.min(i, stats.length-1)] || [];
      const value = valid ? count + ' / ' + valid : '—';
      $('.bm-value',trace).textContent = value;
      seek.value = i;
      seek.setAttribute('aria-valuetext', 'Frame ' + (i+1) + ' · ' + value + ' contact vertices');
      const cursor = $('line',trace);
      const x = 500*seek.value/Math.max(1,+seek.max);
      cursor.setAttribute('x1',x);
      cursor.setAttribute('x2',x);
    }
    function tick() {
      if (!scrubbing) time(clip.currentTime);
      if (!clip.paused) tickID = requestAnimationFrame(tick);
    }
    function status() {
      cancelAnimationFrame(tickID);
      play.classList.toggle('is-playing',!clip.paused);
      for (const b of [play,frame]) b.setAttribute('aria-label',clip.paused ? 'Play example' : 'Pause example');
      tick();
    }
    function sync() {
      const onScreen = dialog.open ? dialog.contains(view) : visible;
      if (wantsPlay && !scrubbing && !document.hidden && onScreen) {
        clip.play().catch(status);
      } else clip.pause();
    }
    async function load(button) {
      if (button === selected) return;
      selected = button;
      const id = button.dataset.source;
      choices.forEach(b => b.setAttribute('aria-pressed', String(b===button)));
      picker.value = id;
      $('.bm-picker span',view).dataset.hours = $('em',button).textContent;
      pinned = null;
      highlight(button.matches(':hover,:focus-visible') ? button : null);
      modes[0].hidden = tactile;
      modes[1].textContent = tactile ? 'Response' : id==='hocap' ? 'SIF' : 'Pose + SIF';
      modes[2].textContent = tactile ? 'Contact' : 'Input';
      modes[3].hidden = tactile || id==='hot3d';
      frame.dataset.views = modes[3].hidden ? '2' : '3';
      frame.classList.toggle('is-square',id==='egotac_sc');
      frame.classList.toggle('is-four-three',id==='egotouch'||id==='opentouch');
      pending?.abort();
      pending = new AbortController();
      clip.pause();
      ctx.clearRect(0,0,pair.width,pair.height);
      clip.poster = root + id + '.webp';
      clip.src = root + id + '.mp4';
      clip.load();
      layer(tactile ? '0' : 'pair');
      track([]);
      sync();
      try {
        const response = await fetch(root+id+'.json',{signal:pending.signal});
        if (!response.ok) throw new Error('Trace unavailable');
        const data = await response.json();
        if (button===selected) track(data);
      } catch (e) {
        if (e.name!=='AbortError' && button===selected) $('.bm-value',trace).textContent='Unavailable';
      }
    }
    for (const button of choices) {
      const name = $('span',button).textContent;
      const option = new Option(name,button.dataset.source);
      option.label = name + (button.hasAttribute('data-ood') ? ' · OOD' : '');
      picker.append(option);
      button.onclick = () => load(button);
    }
    picker.onchange = () => load(choices[picker.selectedIndex]);
    modes.forEach(b=>b.onclick=()=>layer(b.dataset.layer));
    play.onclick = frame.onclick = () => { wantsPlay=clip.paused; sync(); };
    clip.onplay = clip.onpause = status;
    clip.onloadeddata = drawPair;
    clip.onseeked = () => { time(clip.currentTime); drawPair(); };
    seek.onpointerdown = e => { seek.setPointerCapture(e.pointerId); scrubbing = true; sync(); };
    seek.oninput = () => {
      const seconds = (+seek.value + .01)/30;
      if (!clip.src) return;
      clip.currentTime = seconds;
      time(seconds);
    };
    seek.onlostpointercapture = seek.onchange = () => { scrubbing = false; sync(); };
    zoom.onclick = () => {
      if (dialog.open) return dialog.close();
      slot.style.height = slot.offsetHeight+'px';
      dialog.append(view);
      // A stable dialog avoids moving controls while switching layers.
      dialog.style.setProperty('--bm-width',tactile ? '800px' : '832px');
      dialog.showModal();
      zoom.title = 'Close';
      zoom.setAttribute('aria-label','Close enlarged example');
      zoom.focus({preventScroll:true});
      players.forEach(update=>update());
      dialog.onclose = () => {
        slot.append(view);
        slot.style.height = '';
        zoom.title = 'Enlarge example';
        zoom.setAttribute('aria-label',zoom.title);
        zoom.focus({preventScroll:true});
        players.forEach(update=>update());
      };
    };
    document.addEventListener('visibilitychange',sync);
    motion.addEventListener('change',() => { wantsPlay = !motion.matches; sync(); });
    load(choices[0]);
    new IntersectionObserver(entries => {
      visible = entries[entries.length-1].intersectionRatio >= .15;
      sync();
    },{threshold:.15}).observe(slot);
    return sync;
  }
  const players = $$('.bm-slot',section).map(createPlayer);
  dialog.onclick = e => { if (e.target===dialog) dialog.close(); };
}

/* ---------- benchmark clip selectors ---------- */
$$('.bench-example').forEach(example => {
  const select = $('select', example);
  const video = $('video', example);
  const play = $('.play', example);
  const showPoster = () => {
    video.controls = false;
    play.hidden = false;
  };
  select.addEventListener('change', () => {
    const clip = `assets/video/benchmark/${select.value}`;
    video.pause();
    video.poster = `${clip}.jpg`;
    video.src = `${clip}.mp4`;
    showPoster();
  });
  play.addEventListener('click', event => {
    play.hidden = true;
    video.controls = true;
    if (event.detail === 0) video.focus({ preventScroll: true });
    video.play().catch(() => {});
  });
  showPoster();
  select.disabled = false;
});

/* ---------- comparison sliders (pairing demos) ---------- */
$$('.compare').forEach(fig => {
  const range = fig.querySelector('input[type="range"]');
  if (!range) return;
  const left = fig.querySelector('.cmp-label--left');
  const right = fig.querySelector('.cmp-label--right');
  const fits = (label, regionW) => !label || regionW >= label.offsetWidth + 28;
  const sync = () => {
    const p = Number(range.value);
    fig.style.setProperty('--p', `${p}%`);
    const w = fig.clientWidth;
    if (left) left.classList.toggle('is-hidden', !fits(left, w * p / 100));
    if (right) right.classList.toggle('is-hidden', !fits(right, w * (100 - p) / 100));
  };
  range.addEventListener('input', sync);
  addEventListener('resize', sync);
  sync();

  const [original, edited] = $$('video', fig);
  if (!original || !edited) return;
  const card = fig.closest('.pair-item');
  const task = $('.pair-task select', card);
  const direction = task.getAttribute('aria-label').replace(/ task$/, '');
  const play = $('.pair-play', card);
  const seek = $('.pair-controls input', card);
  const time = $('.pair-time', card);
  const status = $('.pair-empty', fig);
  const videos = [original, edited];
  const gloves = $$('.glove-choice', card);
  let resumeAfterSwitch = false;
  const clearPosters = () => videos.forEach(video => video.removeAttribute('poster'));

  const formatTime = seconds => {
    const whole = Math.floor(seconds);
    return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
  };
  const showTime = () => {
    time.textContent = `${formatTime(original.currentTime)} / ${formatTime(Number(seek.max))}`;
  };
  const setPlaying = playing => {
    play.classList.toggle('is-playing', playing);
    play.setAttribute('aria-label', `${playing ? 'Pause' : 'Play'} ${direction} comparison`);
  };
  const pause = () => {
    resumeAfterSwitch = false;
    videos.forEach(video => video.pause());
    setPlaying(false);
  };
  const showStatus = message => {
    status.textContent = message;
    status.hidden = !message;
    fig.classList.toggle('compare--empty', Boolean(message));
  };
  const setEnabled = enabled => {
    play.disabled = seek.disabled = range.disabled = !enabled;
  };
  const prepare = () => {
    if (videos.some(video => video.readyState < HTMLMediaElement.HAVE_METADATA || video.error)) return;
    const duration = Math.min(original.duration, edited.duration);
    if (!Number.isFinite(duration) || duration <= 0) return;
    seek.max = duration;
    seek.value = original.currentTime;
    if (Math.abs(edited.currentTime - original.currentTime) > .001) {
      edited.currentTime = original.currentTime;
    }
    setEnabled(true);
    showStatus('');
    showTime();
    sync();
    if (resumeAfterSwitch) {
      resumeAfterSwitch = false;
      play.click();
    }
  };
  const loadSample = (sameEvent = false) => {
    const option = task.selectedOptions[0];
    const glove = gloves.find(button => button.getAttribute('aria-pressed') === 'true');
    const originalPath = option.dataset.original;
    const editedPath = glove ? option.getAttribute(`data-${glove.dataset.glove}`) : option.dataset.edited;
    const hasPair = Boolean(originalPath && editedPath);
    const resume = sameEvent && (!original.paused || resumeAfterSwitch);
    pause();
    resumeAfterSwitch = resume;
    setEnabled(false);
    fig.classList.toggle('switching-glove', sameEvent);
    if (!sameEvent) {
      seek.max = seek.value = 0;
      time.textContent = '—';
    }
    showStatus(!hasPair ? 'Video pair pending' : sameEvent ? '' : 'Loading comparison…');
    videos.forEach((video, index) => {
      const path = index === 0 ? originalPath : editedPath;
      if (hasPair && video.getAttribute('src') === path) return;
      if (hasPair) video.src = path;
      else video.removeAttribute('src');
      video.load();
    });
    prepare();
  };
  const showPlaybackError = () => {
    pause();
    setEnabled(false);
    showStatus('Unable to play this video pair.');
  };
  const revealGlove = () => {
    if (!edited.seeking && edited.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
      fig.classList.remove('switching-glove');
    }
  };
  edited.addEventListener('loadeddata', revealGlove);
  edited.addEventListener('seeked', revealGlove);

  videos.forEach(video => {
    video.addEventListener('loadedmetadata', prepare);
    video.addEventListener('error', () => {
      if (video.hasAttribute('src') && video.error) showPlaybackError();
    });
  });
  task.addEventListener('change', () => {
    clearPosters();
    loadSample();
  });
  gloves.forEach(button => {
    button.addEventListener('click', () => {
      if (button.getAttribute('aria-pressed') === 'true') return;
      gloves.forEach(choice => choice.setAttribute('aria-pressed', String(choice === button)));
      clearPosters();
      loadSample(true);
    });
  });
  original.addEventListener('timeupdate', () => {
    if (seek.disabled) return;
    if (Math.abs(edited.currentTime - original.currentTime) > .07) {
      edited.currentTime = original.currentTime;
    }
    seek.value = original.currentTime;
    showTime();
  });
  original.addEventListener('ended', pause);
  seek.addEventListener('input', () => {
    clearPosters();
    original.currentTime = edited.currentTime = Number(seek.value);
    showTime();
  });
  play.addEventListener('click', async () => {
    if (!original.paused) {
      pause();
      return;
    }
    if (original.ended) original.currentTime = 0;
    edited.currentTime = original.currentTime;
    setPlaying(true);
    const sample = edited.getAttribute('src');
    try {
      await Promise.all(videos.map(video => video.play()));
    } catch (error) {
      if (edited.getAttribute('src') === sample && error.name !== 'AbortError') showPlaybackError();
    }
  });
  new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) pause();
  }).observe(card);
  loadSample();
});

/* ---------- figure viewer ---------- */
const lightbox = $('#lightbox');
const lightboxImage = $('#lb-img');
const lightboxTitle = $('#lb-title');
const lightboxOriginal = $('#lb-original');

$$('.figure-zoom').forEach(link => {
  link.addEventListener('click', event => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    const image = $('img', link);
    lightboxImage.src = link.href;
    lightboxImage.alt = image?.alt || link.dataset.caption;
    lightboxTitle.textContent = link.dataset.caption || $('figcaption', link.closest('figure')).textContent.trim();
    lightboxOriginal.href = link.href;
    lightbox.showModal();
    document.body.style.overflow = 'hidden';
  });
});
$('#lb-close').addEventListener('click', () => lightbox.close());
lightbox.addEventListener('click', event => {
  if (event.target === lightbox) lightbox.close();
});
lightbox.addEventListener('close', () => { document.body.style.overflow = ''; });

/* ---------- copy BibTeX ---------- */
const copyBtn = $('#copy');
const copyLabel = $('span', copyBtn);
const copyMessage = $('#copy-message');
const bibtex = $('#bibtex');
let copyReset;

copyBtn.addEventListener('click', async () => {
  let copied = false;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(bibtex.textContent);
      copied = true;
    }
  } catch {
    // Clipboard access can be denied even when the API is available.
  }

  if (!copied) {
    // Non-local HTTP previews cannot use the async Clipboard API.
    const selection = window.getSelection();
    const range = document.createRange();
    range.selectNodeContents(bibtex);
    selection.removeAllRanges();
    selection.addRange(range);
    try {
      copied = document.execCommand('copy');
    } catch {
      // Keep the citation selected for manual copying.
    }
    if (copied) selection.removeAllRanges();
  }

  clearTimeout(copyReset);
  copyBtn.toggleAttribute('data-copied', copied);
  copyLabel.textContent = copied ? 'Copied' : 'Copy BibTeX';
  copyMessage.textContent = copied ? '' : 'BibTeX selected. Use your browser’s Copy command.';
  if (copied) {
    copyReset = setTimeout(() => {
      copyBtn.removeAttribute('data-copied');
      copyLabel.textContent = 'Copy BibTeX';
    }, 2000);
  }
});

/* ---------- cover teaser ---------- */
const teaser = $('#hero-teaser');
const teaserPlay = $('.hero-media .play');
const mobileTeaser = matchMedia('(max-width: 640px)');
const wideTeaser = { src: teaser.getAttribute('src'), poster: teaser.getAttribute('poster') };
const teaserTime = teaserPlay.querySelector('time');
const syncTeaser = () => {
  const mobile = mobileTeaser.matches;
  const src = mobile ? teaser.dataset.mobileSrc : wideTeaser.src;
  const poster = mobile ? teaser.dataset.mobilePoster : wideTeaser.poster;
  if (teaser.getAttribute('poster') !== poster) teaser.poster = poster;
  teaserTime.textContent = mobile ? '0:32' : '2:12';
  teaserTime.dateTime = mobile ? 'PT32S' : 'PT132S';
  teaser.querySelector('a').href = src;
  if (teaser.getAttribute('src') !== src) teaser.src = src;
};
syncTeaser();
mobileTeaser.addEventListener('change', syncTeaser);
teaser.controls = false;
teaserPlay.hidden = false;
const startTeaser = event => {
  // Keep the current cut playing across orientation changes.
  mobileTeaser.removeEventListener('change', syncTeaser);
  teaser.controls = true;
  teaserPlay.hidden = true;
  if (event.detail === 0) teaser.focus({ preventScroll: true });
  teaser.play().catch(() => {});
};
teaserPlay.addEventListener('click', startTeaser);
teaser.addEventListener('click', event => {
  if (teaser.controls) return;
  event.preventDefault();
  startTeaser(event);
});
teaser.addEventListener('ended', () => {
  teaser.controls = false;
  teaserPlay.hidden = false;
  syncTeaser();
  mobileTeaser.addEventListener('change', syncTeaser);
  teaser.load();
});

