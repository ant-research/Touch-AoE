// Illustrative feature space, with a repeatable layout for both comparison modes.
const tau = Math.PI * 2;
const mix = (a,b,t) => a+(b-a)*t;
export function ease(x) {
  const u = Math.min(1,Math.max(0,x));
  return u*u*(3-2*u);
}

function generator() {
  let seed = 83;
  return () => (seed = seed*16807 % 2147483647) / 2147483647;
}

function glow(ctx,x,y,rx,ry,color,opacity) {
  ctx.save();
  ctx.translate(x,y);
  ctx.scale(rx,ry);
  const gradient = ctx.createRadialGradient(0,0,0,0,0,1);
  gradient.addColorStop(0,color);
  gradient.addColorStop(1,color+'00');
  ctx.globalAlpha *= opacity;
  ctx.fillStyle = gradient;
  ctx.fillRect(-1,-1,2,2);
  ctx.restore();
}

// Project a broad volume of dust onto a shallow, uneven sheet.
function surface(u,z) {
  return .426 + .059*Math.sin(7*u+.6) + .029*Math.cos(14*u)
    + z*(.15+.07*Math.sin(11*u+.5)) + .075*Math.sin(9*u+3*z);
}

function dot(ctx,x,y,r) {
  ctx.moveTo(x+r,y);
  ctx.arc(x,y,r,0,tau);
}

// Render the distant layers only on resize.
function atmosphere(ctx,w,h) {
  const random = generator();
  const scatter = () => random()+random()+random()-1.5;
  for (let j=0;j<22;j++) {
    const u = (j+1)/24;
    glow(ctx,u*w,h*surface(u,0),w*.16,h*.29,'#94aab9',.089*Math.sin(u*Math.PI));
  }
  // Fine contours follow the same surface at different depths.
  const veil = ctx.createLinearGradient(0,0,w,0);
  veil.addColorStop(0,'#779caf00');
  veil.addColorStop(.28,'#7598a3');
  veil.addColorStop(.68,'#668596');
  veil.addColorStop(1,'#58728d00');
  ctx.strokeStyle = veil;
  for (let j=0;j<60;j++) {
    const z = scatter()*.56;
    ctx.beginPath();
    for (let k=0;k<=128;k++) {
      const u = k/128;
      const depth = z+.18*Math.sin(6*u+z*3+j*.07);
      ctx.lineTo(u*w,surface(u,depth)*h);
    }
    ctx.lineWidth = j%4 ? .6 : 4;
    ctx.globalAlpha = j%4 ? .126 : .044;
    ctx.stroke();
  }
  const tones = ['#aebec8','#8da6b3','#567587','#496c79','#799696','#b8c8d0'];
  for (let layer=0;layer<tones.length;layer++) {
    ctx.fillStyle = tones[layer];
    ctx.globalAlpha = [.44,.48,.48,.38,.47,.4][layer];
    ctx.beginPath();
    for (let j=0;j<w*3.2;j++) {
      const u = random();
      const z = scatter()*.79;
      const v = surface(u,z) + scatter()*(layer<2 ? .24 : .11);
      const taper = ease(u*5)*ease((1-u)*5)*ease(v*6)*ease((.81-v)*7);
      const radius = (.29+random()**5*(layer<2 ? 1.26 : .79))*taper;
      if (radius>.12) dot(ctx,w*u,h*v,radius);
    }
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

// A point follows a cubic curve with a vertical tangent at either end.
function trace(ctx,from,to,color,travel,active,phase,compact) {
  const [x,y,bottom,gutter] = from, [endX,endY] = to;
  const edge = compact ? -5 : -24;
  const bend = Math.max(18,endY*.68);
  const path = t => {
    if (gutter!==undefined) {
      if (t<.4) {
        const u = t/.4;
        return [mix(x,gutter,ease(u*u)),mix(y,bottom+4,ease(u))];
      }
      if (t<.7) return [gutter,mix(bottom+4,edge,(t-.4)/.3)];
    } else if (t<.5) return [x,mix(y,edge,t*2)];
    const s = gutter!==undefined ? (t-.7)/.3 : 2*t-1;
    return [mix(gutter ?? x,endX,ease(s)),mix(edge,endY,s)+s*(1-s)*(1-2*s)*bend];
  };
  ctx.save();
  const tone = ctx.createLinearGradient(x,y,x,endY);
  tone.addColorStop(0,'#ffffff');
  tone.addColorStop(.42,color);
  tone.addColorStop(1,color);
  const intensity = active ? 1 : travel===1 ? 0 : Math.sin(Math.PI*travel);
  ctx.globalAlpha = .2+.48*intensity;
  ctx.strokeStyle = tone;
  ctx.lineWidth = active ? 1.15 : .8;
  ctx.beginPath();
  for (let i=compact && !intensity ? 43 : 0;i<=60;i++) ctx.lineTo(...path(i/60));
  ctx.stroke();
  if (intensity>.001) {
    for (let j=0;j<36;j++) {
      const t = active ? (phase*.5+j*.618)%1 : travel-.014*j;
      if (t<0) continue;
      const [px,py] = path(t);
      ctx.fillStyle = j%3 ? color : '#ffffff';
      ctx.globalAlpha = intensity*(1-j/43);
      ctx.beginPath();
      dot(ctx,px+Math.sin(j*17)*j*.11,py,1.65-j*.029);
      ctx.fill();
    }
  }
  ctx.restore();
}

export function createField(canvas,colors) {
  const ctx = canvas.getContext('2d');
  const sky = document.createElement('canvas');
  const random = generator();
  const pairs = Array.from({length:520},(_,i)=>({
    x:.095+random()*.81, z:random()+random()-1, phase:random(),
    side:i%2 ? -1 : 1, size:.45+random()*.93
  }));
  let w,h,top,starts,compact;
  function resize(space,crops) {
    const bounds = space.getBoundingClientRect();
    w = bounds.width;
    h = bounds.height;
    if (!w || !h) return;
    const ratio = Math.min(2,Math.max(1.5,devicePixelRatio));
    const rings = crops.map(c=>c.querySelector('i').getBoundingClientRect());
    top = Math.ceil(bounds.top-Math.min(...rings.map(r=>r.top)));
    compact = rings[2].top>rings[0].bottom;
    starts = rings.map((r,i)=>{
      const x = r.left+r.width/2-bounds.left;
      const y = r.bottom-bounds.top;
      if (!compact || i===2) return [x,y];
      // Route the two upper traces along the gutter beside the third image.
      const bottom = crops[i].getBoundingClientRect().bottom-bounds.top;
      return [x,y,bottom,w*.5+(i ? 3 : -7)];
    });
    canvas.style.height = (h+top)+'px';
    canvas.width = Math.round(w*ratio);
    canvas.height = Math.round((h+top)*ratio);
    ctx.setTransform(ratio,0,0,ratio,0,top*ratio);
    if (sky.width!==canvas.width || sky.height!==Math.round(h*ratio)) {
      sky.width = canvas.width;
      sky.height = Math.round(h*ratio);
      const background = sky.getContext('2d');
      background.scale(ratio,ratio);
      atmosphere(background,w,h);
    }
  }

  function render(progress,phase,travel,focus,alignment) {
    if (!w || !h) return;
    ctx.clearRect(0,-top,w+1,h+top+1);
    const arc = Math.sin(progress*Math.PI);
    const gap = Math.max(.086*w,47);
    const center = .345*w;
    const near = center+gap/2, far = .774*w;
    const y = h*.445;
    const lift = h*.17*arc;
    const points = [[center-gap/2,y],[mix(far,near,progress),y-lift],[mix(near,far,progress),y+lift]];
    ctx.globalAlpha = focus<0 ? 1 : .54;
    ctx.drawImage(sky,0,0,w,h);

    const count = Math.min(pairs.length,Math.round(w*.53));
    for (let channel=0;channel<2;channel++) {
      ctx.beginPath();
      ctx.fillStyle = colors[channel];
      for (let i=0;i<count;i++) {
        const p = pairs[i];
        const t = ease((alignment-.26*p.phase)/.74);
        const sign = channel ? p.side : -p.side;
        const x = p.x+sign*mix(.03+p.phase*.053,1.65/w,t);
        const v = surface(x,p.z*.76)+sign*(1-t)*.084*Math.sin(p.phase*tau);
        const drift = phase*.54+p.phase*tau;
        dot(ctx,w*x+2.8*Math.sin(drift),h*v+2*Math.cos(drift),p.size*ease((.8-v)*8)*ease(v*8));
      }
      ctx.globalAlpha = focus<0 ? .56 : .25;
      ctx.fill();
    }

    // A moving neighbourhood follows each sample instead of a drawn trajectory.
    points.forEach(([x,py],i)=>{
      const active = focus===i;
      const muted = focus>=0 && !active;
      ctx.globalAlpha = muted ? .25 : 1;
      glow(ctx,x,py,w*.081,h*.24,colors[i],active ? .27 : .12);
      ctx.fillStyle = colors[i];
      ctx.globalAlpha = muted ? .16 : active ? .8 : .48;
      ctx.beginPath();
      for (let j=i;j<count;j+=3) {
        const p = pairs[j];
        const depth = p.phase*tau+phase*.18;
        const spread = (.45+p.x)*(active ? .76 : 1);
        const dx = p.z*spread*w*.087-Math.sin(depth)*arc*(i===0 ? 0 : 11);
        const dy = Math.cos(depth)*spread*h*.086+dx*.12;
        dot(ctx,x+dx,py+dy,p.size*(active ? 1.2 : .89));
      }
      ctx.fill();
    });

    // The nearest pair shares a narrow stream of grains, with no rigid baseline.
    for (let k=1;k<=2;k++) {
      const strength = k===1 ? progress : 1-progress;
      const [ax,ay] = points[0], [bx,by] = points[k];
      const ink = ctx.createLinearGradient(ax,ay,bx,by);
      ink.addColorStop(0,colors[0]);
      ink.addColorStop(1,colors[k]);
      ctx.fillStyle = ink;
      ctx.globalAlpha = strength**3*(focus<0 || focus===0 || focus===k ? .78 : .25);
      ctx.beginPath();
      for (let j=0;j<85;j++) {
        const t = (j*.618+phase*.045)%1;
        const depth = Math.sin(t*Math.PI);
        const bend = depth*(6+pairs[j].z*12);
        dot(ctx,mix(ax,bx,t),mix(ay,by,t)+bend,pairs[j].size);
      }
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    points.forEach((point,i)=>{
      const start = starts[i];
      const active = focus===i;
      const muted = focus>=0 && !active;
      if (!muted) trace(ctx,start,point,colors[i],travel,active,phase,compact);
      const [x,py] = point;
      const r = (w<600 ? 4.3 : 5)+(active ? 1.6 : 0);
      ctx.globalAlpha = muted ? .38 : 1;
      glow(ctx,x,py-19,18,14,'#ffffff',.86);
      glow(ctx,x,py,r*3,r*3,'#ffffff',.93);
      ctx.beginPath();
      dot(ctx,x,py,r);
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();
      ctx.fillStyle = colors[i];
      ctx.fill();
      ctx.beginPath();
      dot(ctx,x,py,r+3);
      ctx.strokeStyle = colors[i];
      ctx.lineWidth = active ? 1.4 : .7;
      ctx.stroke();
      ctx.globalAlpha = 1;
    });
    const anchors = [center+arc*w*.021,far-arc*w*.03];
    anchors.forEach((x,i)=>{
      const gradient = ctx.createLinearGradient(0,y,0,h*.81);
      gradient.addColorStop(0,'#748b9300');
      gradient.addColorStop(1,'#748b9399');
      ctx.strokeStyle = gradient;
      ctx.lineWidth = .9;
      ctx.beginPath();
      ctx.moveTo(x,y+12);
      ctx.lineTo(x,h*.81);
      ctx.stroke();
    });
    return {points,anchors};
  }
  return {resize,render};
}
