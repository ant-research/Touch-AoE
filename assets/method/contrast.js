import {createField,ease} from './particles.js';

export function setupContrast(stage,motion) {
  const space = stage.querySelector('.feature-space');
  const colors = ['#2b736e','#a15c40','#42698a'];
  const views = [...stage.querySelectorAll('[data-sample]')];
  const crops = views.map(view=>view.querySelector('.finger-crop'));
  const points = [...space.querySelectorAll('.feature-point')];
  const field = createField(space.querySelector('canvas'),colors);
  const labels = [...space.querySelectorAll('.force-label')];
  const modes = [...stage.querySelectorAll('button[data-rule]')];
  const replay = stage.querySelector('.field-replay');
  const slider = stage.querySelector('input');
  const note = stage.querySelector('#contrast-result');
  const target = note.textContent;
  let position = 1, travel = 1, phase = 0, focus = -1;
  let frame = 0, last = 0, running = null, stepTimer;
  let visible = false, ready = true, manual = false;

  function show(progress) {
    position = progress;
    const value = Math.round(position*100);
    const contact = value>=50;
    const rule = contact ? 'contact' : 'appearance';
    if (stage.dataset.rule !== rule) {
      stage.dataset.rule = rule;
      labels[0].textContent = contact ? 'Same contact' : 'Both bare';
      labels[1].textContent = contact ? 'No contact' : 'Gloved';
      note.textContent = contact ? target : 'Both hands are bare, but only one makes contact.';
      for (const mode of modes) mode.setAttribute('aria-pressed', String(mode.dataset.rule===rule));
    }
    slider.value = value;
    slider.setAttribute('aria-valuetext', value===0 ? 'Appearance' : value===100 ? 'Touch-AoE' : value+'% toward Touch-AoE');
    stage.style.setProperty('--thumb', value+'%');
    const emphasis = ease(Math.abs(position*2-1));
    for (const label of labels) {
      label.style.opacity = .7+.3*emphasis;
      label.style.setProperty('--rise',4*(1-emphasis)*(contact ? 1 : -1)+'px');
    }
  }

  function draw() {
    // Let the surrounding pairs finish converging just after the labelled examples.
    const pairs = running?.demo ? ease((running.elapsed-1250)/2750) : position;
    const layout = field.render(position,phase,travel,focus,pairs);
    if (!layout) return;
    stage.style.setProperty('--extract',travel<1 ? Math.sin(Math.PI*travel) : 0);
    points.forEach((point,i)=>{
      point.style.left = layout.points[i][0]+'px';
      point.style.top = layout.points[i][1]+'px';
    });
    labels.forEach((label,i)=>label.style.left = layout.anchors[i]+'px');
  }

  function highlight(index) {
    focus = index;
    views.forEach((view,i)=>{
      for (const node of [view,points[i]]) {
        node.classList.toggle('is-linked',i===index);
        node.classList.toggle('is-muted',index>=0 && i!==index);
      }
    });
    draw();
  }
  views.forEach((view,i)=>{
    view.style.setProperty('--signal',colors[i]);
    points[i].style.setProperty('--signal',colors[i]);
    for (const button of [crops[i],points[i]]) {
      button.addEventListener('pointerenter',e=>{if (e.pointerType!=='touch') highlight(i);});
      button.addEventListener('pointerleave',e=>{if (e.pointerType!=='touch') highlight(-1);});
      button.addEventListener('focus',()=>highlight(i));
      button.addEventListener('blur',()=>highlight(-1));
      button.addEventListener('click',()=>highlight(i));
    }
  });
  stage.addEventListener('keydown',e=>{if (e.key==='Escape') highlight(-1);});
  document.addEventListener('pointerdown',e=>{
    if (focus>=0 && !e.target.closest('.finger-crop,.feature-point')) highlight(-1);
  });

  function request() {
    if (!frame && !motion.matches && !document.hidden && visible) frame = requestAnimationFrame(tick);
  }
  function tick(now) {
    frame = 0;
    if (!visible || document.hidden || motion.matches) return;
    if (!running && now-last<1000/(focus<0 ? 12 : 30)) return request();
    const dt = last ? Math.min(80,now-last) : 0;
    last = now;
    phase += dt/1000;
    if (running) {
      running.elapsed += dt;
      const {elapsed,demo,from,to,duration} = running;
      if (demo) {
        travel = ease(elapsed/680);
        show(ease((elapsed-1250)/2010));
      } else show(from+(to-from)*ease(elapsed/duration));
      if (elapsed>=duration) running = null;
    }
    draw();
    request();
  }

  function takeControl() {
    manual = true;
    running = null;
    travel = 1;
    clearTimeout(stepTimer);
    if (focus!==-1) highlight(-1);
  }
  function play() {
    show(0);
    travel = motion.matches ? 1 : 0;
    draw();
    if (motion.matches) {
      stepTimer = setTimeout(()=>{show(1);draw();},1500);
    } else {
      last = 0;
      running = {demo:true,elapsed:0,duration:4000};
      request();
    }
  }

  // Re-entering the field restarts its story until the reader takes control.
  new IntersectionObserver(([entry])=>{
    visible = entry.isIntersecting;
    if (!visible) {
      ready = true;
      last = 0;
      if (focus!==-1) highlight(-1);
      if (!manual && !motion.matches) {
        running = null;
        travel = 1;
        show(0);
        draw();
      }
    } else {
      if (ready && !manual && !motion.matches && entry.intersectionRatio>=.65) {
        ready = false;
        play();
      }
      request();
    }
  },{threshold:[0,.65]}).observe(space);
  document.addEventListener('visibilitychange',()=>{last=0;request();});
  motion.addEventListener('change',()=>{
    if (motion.matches) {
      takeControl();
      show(1);
      draw();
    } else request();
  });
  slider.addEventListener('pointerdown',takeControl);
  slider.addEventListener('input',()=>{
    takeControl();
    show(slider.valueAsNumber/100);
    draw();
  });
  for (const mode of modes) mode.addEventListener('click', () => {
    takeControl();
    const to = mode.dataset.rule==='contact' ? 1 : 0;
    if (motion.matches || to===position) {
      show(to);
      draw();
    } else {
      running = {from:position,to,duration:1150*Math.sqrt(Math.abs(to-position)),elapsed:0};
      request();
    }
  });
  replay.addEventListener('click',()=>{
    takeControl();
    play();
  });

  function resize() {
    field.resize(space,crops);
    draw();
  }
  show(motion.matches ? 1 : 0);
  resize();
  const observer = new ResizeObserver(resize);
  observer.observe(space);
  observer.observe(stage.querySelector('.contrast-views'));
}
