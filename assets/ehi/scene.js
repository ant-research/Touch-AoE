import * as T from './three.module.min.js';
import { createGrasp, parent } from './grasp.js';
import { createSurface } from './surface.js';
import { createRig } from './rig.js';
import { createDetail } from './detail.js';

const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
const clamp = (x, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));
const smooth = (lo, hi, x) => T.MathUtils.smoothstep(x, lo, hi);
const edge = [78, 79, 108, 120, 119, 117, 118, 122, 38, 92, 234, 239, 279, 215, 214, 121];
const axisZ = V(0, 0, 1);
const ringSize = edge.length;
const rimCount = 6;
const vertices = 778 + rimCount * ringSize;

function geometry(size) {
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.BufferAttribute(new Float32Array(size * 3), 3));
  return geo;
}
function points(geo, color, size, opacity = 1) {
  const shader = new T.ShaderMaterial({
    uniforms: { ink: { value: new T.Color(color) }, size: { value: size }, alpha: { value: opacity } },
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    vertexShader: `uniform float size;
    void main(){ gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_PointSize=size; }`,
    fragmentShader: `uniform vec3 ink; uniform float alpha;
    void main(){
      float d=length(gl_PointCoord-.5)*2.;
      gl_FragColor=vec4(ink,alpha*(1.-smoothstep(.35,1.,d)));
    }`,
  });
  const obj = new T.Points(geo, shader);
  obj.frustumCulled = false;
  return obj;
}
function handSurface(faces) {
  const geo = geometry(vertices);
  const surface = faces.flat();
  for (let n = 0; n < rimCount; n++) {
    for (let i = 0; i < ringSize; i++) {
      const j = (i + 1) % ringSize;
      const a = n ? 778 + (n - 1) * ringSize + i : edge[i];
      const b = n ? 778 + (n - 1) * ringSize + j : edge[j];
      const c = 778 + n * ringSize + i,
        d = 778 + n * ringSize + j;
      const forward = faces.some(
        (face) => face.includes(edge[i]) && face[(face.indexOf(edge[i]) + 1) % 3] === edge[j],
      );
      surface.push(...(forward ? [b, a, c, c, d, b] : [a, b, c, c, b, d]));
    }
  }
  geo.setIndex(surface);
  geo.setAttribute('signal', new T.BufferAttribute(new Float32Array(vertices * 3), 3));
  const material = new T.ShaderMaterial({
    uniforms: {
      simulation: { value: 0 },
      tactile: { value: new T.Vector2() },
      xray: { value: 0 },
      pose: { value: 1 },
      detail: { value: false },
      anchor: { value: V() },
    },
    side: T.DoubleSide,
    transparent: true,
    vertexShader: `attribute vec3 signal;
    varying vec3 n, fields; varying vec3 local;
    void main(){
      n=normalMatrix*normal;fields=signal;local=position;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    }`,
    fragmentShader: `uniform float simulation; uniform vec2 tactile;
    varying vec3 n, fields, local; uniform float pose,xray; uniform bool detail; uniform vec3 anchor;
    void main(){
      if(!detail && fields.z>0. && !gl_FrontFacing) discard;
      if(detail && distance(local,anchor)>55.) discard;
      vec3 N=normalize(n);
      if(!gl_FrontFacing) N=-N;
      float facing=abs(N.z);
      float rim=pow(1.-facing,2.);
      float key=max(0.,dot(N,normalize(vec3(-.32,.86,.37))));
      float fill=max(0.,dot(N,normalize(vec3(.84,-.3,.28))));
      float shine=pow(max(0.,dot(N,normalize(vec3(-.25,.73,.65)))),12.);
      vec3 base=vec3(.085,.15,.24)+vec3(.52,.64,.74)*key+vec3(.19,.29,.38)*fill;
      base+=vec3(.19,.2,.22)*shine + rim*vec3(.4,.62,.73);
      base+=.09*vec3(.35,.6,.93)*facing;
      base=base/(1.+.21*base);
      base=mix(vec3(.06,.095,.14)+.26*rim,base,.47+.53*pose);
      float c=fields.x, r=fields.y;
      // At close range, evaluate the same 2 mm threshold on the surface
      // between vertices. The replay continues to use its recorded fields.
      if(simulation>0. && fields.z==0.){
        float gap=max(0.,length(local)-simulation);
        float aa=clamp(fwidth(gap),.06,.45);
        c=tactile.x*(1.-smoothstep(2.-aa,2.+aa,gap));
        r=tactile.y*(1.-smoothstep(0.,2.,gap));
      }
      vec3 heat=mix(vec3(1.,.18,.035),vec3(1.,.74,.15),smoothstep(.12,.7,r));
      heat=mix(heat,vec3(1.,.99,.75),smoothstep(.66,1.,r));
      base=mix(base,vec3(1.,.66,.12)+.16*key,simulation>0.?c:step(.5,c));
      base=mix(base,heat,smoothstep(.001,.19,r));
      float a=1.-smoothstep(.08,1.,fields.z);
      if(xray>0. && !detail){
        if(!gl_FrontFacing) discard;
        base=mix(base,vec3(.15,.34,.54)+vec3(.20,.32,.41)*key+vec3(.30,.42,.49)*rim,xray);
        a=mix(a,(.22+.13*key+.36*rim)*(1.-smoothstep(.03,.96,fields.z)),xray);
      }
      if(detail) a=1.-smoothstep(43.,55.,distance(local,anchor));
      gl_FragColor=vec4(base,a);
    }`,
  });
  const mesh = new T.Mesh(geo, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;
  const wire = new T.Mesh(
    geo,
    new T.ShaderMaterial({
      uniforms: { weight: { value: 0.13 } },
      wireframe: true,
      transparent: true,
      depthWrite: false,
      side: T.FrontSide,
      vertexShader: `attribute vec3 signal;varying float fade;void main(){
      fade=1.-signal.z;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      gl_Position.z-=.0004*gl_Position.w;}`,
      fragmentShader: `uniform float weight;varying float fade;void main(){gl_FragColor=vec4(.75,.91,1.,weight*fade);}`,
    }),
  );
  wire.frustumCulled = false;
  wire.renderOrder = 3;
  return { mesh, wire, geo };
}

function makeHand(faces, group) {
  const { mesh, wire, geo } = handSurface(faces);
  const bones = geometry(40);
  const skeleton = new T.LineSegments(
    bones,
    new T.LineBasicMaterial({
      color: 0xb8eaff,
      transparent: true,
      opacity: 0.58,
      depthTest: false,
      depthWrite: false,
    }),
  );
  skeleton.frustumCulled = false;
  skeleton.renderOrder = 5;
  const joints = points(geometry(21), 0xc6f2ff, 8, 0.95);
  joints.material.depthTest = false;
  joints.renderOrder = 6;
  const fieldGeo = geometry(21 * 6);
  const field = new T.LineSegments(
    fieldGeo,
    new T.LineBasicMaterial({
      color: 0x56f6e1,
      transparent: true,
      opacity: 0.95,
      depthTest: false,
      depthWrite: false,
    }),
  );
  field.frustumCulled = false;
  field.renderOrder = 7;
  const ends = points(geometry(21), 0x66ffdb, 6);
  ends.material.depthTest = false;
  ends.renderOrder = 8;
  const markers = points(geometry(778), 0xffca6e, 6);
  markers.material.blending = T.NormalBlending;
  markers.material.depthTest = false;
  markers.renderOrder = 8;
  // Project the responses through the hand so that palmar vertices stay legible.
  const glow = new T.Points(
    geometry(778),
    new T.ShaderMaterial({
      transparent: true,
      depthTest: false,
      depthWrite: false,
      uniforms: { scale: { value: 1 }, opacity: { value: 1 } },
      vertexShader: `attribute vec3 signal;uniform float scale;varying float heat;
      void main(){
        heat=signal.y;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        gl_PointSize=scale*(9.+21.*heat);
      }`,
      fragmentShader: `varying float heat;uniform float opacity;
      void main(){
        float d=length(gl_PointCoord-.5)*2.;
        float a=(1.-smoothstep(.0,1.,d))*smoothstep(.025,.78,heat);
        vec3 ink=mix(vec3(.96,.13,.065),vec3(1.,.46,.05),smoothstep(.5,.92,heat)*(1.-d));
        gl_FragColor=vec4(ink,opacity*a);
      }`,
    }),
  );

  glow.geometry.setAttribute('position', geo.attributes.position);
  glow.geometry.setAttribute('signal', geo.attributes.signal);
  glow.geometry.setDrawRange(0, 778);
  glow.frustumCulled = false;
  glow.renderOrder = 7;
  group.add(mesh, wire, skeleton, joints, field, ends, markers, glow);
  return { mesh, wire, geo, surface: createSurface(geo), skeleton, joints, field, ends, markers, glow };
}

function buildOrb(group, radius) {
  const orb = new T.Mesh(
    new T.SphereGeometry(radius, 96, 64),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: true,
      uniforms: { glass: { value: 0 } },
      vertexShader: `varying vec3 n;varying vec3 p;
    void main(){n=normalMatrix*normal;p=normal;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `uniform float glass; varying vec3 n;varying vec3 p;
    void main(){
      vec3 N=normalize(n);
      float edge=pow(1.-abs(N.z),1.55);
      float high=pow(max(0.,dot(N,normalize(vec3(-.4,.75,.5)))),6.);
      float low=pow(max(0.,dot(N,normalize(vec3(.46,-.84,.1)))),4.);
      vec3 base=mix(vec3(.045,.10,.17),vec3(.15,.32,.39),.42+.30*N.y);
      base+=vec3(.36,.47,.48)*high+vec3(.14,.24,.26)*low;
      base+=vec3(.59,.82,.85)*edge;
      // A thin Fresnel edge locates the contact surface without masking the pads.
      float grazing=1.-abs(N.z);
      float rim=pow(grazing,5.);
      float sheen=pow(high,4.);
      vec3 shell=mix(vec3(.32,.71,.88),vec3(.83,.97,1.),rim+.48*sheen);
      float alpha=.045+.145*edge+.64*rim+.19*sheen+.08*low;
      gl_FragColor=mix(vec4(base,.42+.54*edge),vec4(shell,alpha),glass);
    }`,
    }),
  );
  orb.renderOrder = 2;
  group.add(orb);
  const dots = [],
    surface = [];
  const radial = (theta, phi, r) => [
    r * Math.sin(theta) * Math.cos(phi),
    r * Math.cos(theta),
    r * Math.sin(theta) * Math.sin(phi),
  ];
  for (let i = 1; i < 96; i++) {
    const theta = (Math.PI * i) / 96,
      n = Math.round(195 * Math.sin(theta));
    for (let k = 0; k < n; k++) dots.push(...radial(theta, (2 * Math.PI * k) / n, radius + 0.2));
  }
  for (let i = 1; i < 16; i++)
    for (let j = 0; j < 128; j++) {
      surface.push(
        ...radial((i * Math.PI) / 16, (j * Math.PI) / 64, radius + 0.2),
        ...radial((i * Math.PI) / 16, ((j + 1) * Math.PI) / 64, radius + 0.2),
      );
    }
  for (let i = 0; i < 24; i++)
    for (let j = 0; j < 64; j++) {
      surface.push(
        ...radial((j * Math.PI) / 64, (i * Math.PI) / 12, radius + 0.2),
        ...radial(((j + 1) * Math.PI) / 64, (i * Math.PI) / 12, radius + 0.2),
      );
    }
  const geo = geometry(dots.length / 3);
  geo.attributes.position.array.set(dots);
  const dotObj = points(geo, 0x9edee8, 2.2, 0.22);
  dotObj.renderOrder = 3;
  const lines = geometry(surface.length / 3);
  lines.attributes.position.array.set(surface);
  const grid = new T.LineSegments(
    lines,
    new T.LineBasicMaterial({ color: 0xa6d7dc, transparent: true, opacity: 0.22, depthWrite: false }),
  );
  grid.renderOrder = 3;
  group.add(dotObj, grid);
  return { orb, dotObj, grid };
}
function guides(group) {
  const dust = [],
    ticks = [];
  for (let i = 0; i < 480; i++) {
    const a = (i * Math.PI) / 240;
    const p = (r) => [r * Math.cos(a), 0, r * Math.sin(a)];
    if (i % 2 === 0) dust.push(...p(176));
    if (i % 4 === 0) ticks.push(...p(177), ...p(i % 20 === 0 ? 183 : 179));
  }
  const pointsGeo = geometry(dust.length / 3);
  pointsGeo.attributes.position.array.set(dust);
  group.add(points(pointsGeo, 0x94b8d5, 2, 0.5));
  const tickGeo = geometry(ticks.length / 3);
  tickGeo.attributes.position.array.set(ticks);
  group.add(
    new T.LineSegments(
      tickGeo,
      new T.LineBasicMaterial({ color: 0x89a6be, transparent: true, opacity: 0.4 }),
    ),
  );
}

export async function createScene(canvas, lens, invalidate) {
  const [data, wrap] = await Promise.all([
    fetch(new URL('./grasp.json', import.meta.url)).then((r) => r.json()),
    fetch(new URL('./wrap.bin', import.meta.url)).then((r) => r.arrayBuffer()),
  ]);
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  const scene = new T.Scene(),
    camera = new T.OrthographicCamera(-200, 200, 150, -150, 1, 1800);
  camera.position.z = 850;
  const root = new T.Group(),
    world = new T.Group(),
    orb = new T.Group(),
    rings = new T.Group();
  scene.add(root);
  root.add(world, rings);
  world.add(orb);
  guides(rings);
  rings.position.y = -76;
  const hands = [makeHand(data.faces, world), makeHand(data.leftFaces, world)];
  const grasp = createGrasp(data, wrap);
  const rig = createRig(canvas);
  let replay,
    frameHands,
    cuff,
    replaySide = -1,
    refineIndex,
    objectGuide,
    showObjects = true;
  let soloPose = false,
    replayFinger = null;
  const ball = buildOrb(orb, data.radius);
  const drawDetail = createDetail(renderer, lens, hands, ball, data.radius);
  const sampleVertices = [...new Set(data.samples)];
  let yaw = 0,
    pitch = 0.24,
    zoom = 1,
    drag = null,
    egoView = false,
    ego = null,
    dirty = true,
    prev = '';
  function resize() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    const span = (egoView ? Math.max(475, (310 * w) / h) : Math.max(424, (259 * w) / h)) / zoom;
    const ratio = renderer.getPixelRatio() * clamp(w / span / 2.5, 0.46, 1.6);
    for (const h of hands) {
      h.glow.material.uniforms.scale.value = ratio;
      h.markers.material.uniforms.size.value = ratio * (egoView ? 4 : 6.5);
      h.joints.material.uniforms.size.value = ratio * 8;
      h.ends.material.uniforms.size.value = ratio * 6;
    }
    ball.dotObj.material.uniforms.size.value = ratio * 2.4;
    camera.left = -span / 2;
    camera.right = span / 2;
    camera.top = ((span / 2) * h) / w;
    camera.bottom = -camera.top;
    camera.updateProjectionMatrix();
    dirty = true;
    invalidate();
  }
  new ResizeObserver(resize).observe(canvas);
  resize();
  function rotate(dx, dy) {
    yaw += dx;
    pitch = clamp(pitch + dy, -1.49, 1.49);
    dirty = true;
    invalidate();
  }
  const pointers = new Map(),
    ray = new T.Raycaster();
  let pin = null,
    pinch = 0;
  const responseAt = (gap, pressure) => (1 - smooth(0, 2, gap)) * (0.13 + 0.87 * pressure);
  function signals(position, motion, origin) {
    const gap = Math.max(0, position.length() - data.radius);
    const travel = Math.hypot(
      position.x - origin.x,
      position.y + motion.lift - origin.y,
      position.z - origin.z,
    );
    return [travel, gap, +(gap < 2), responseAt(gap, motion.pressure)];
  }
  function trackVertex(h = 1, i = 350) {
    grasp.sample(0);
    const origin = grasp.position(V(), i, h);
    const point = V(),
      base = grasp.fingerFor(i);
    const bends = [];
    const values = Array.from({ length: 361 }, (_, frame) => {
      const motion = grasp.sample(frame / 360);
      grasp.position(point, i, h);
      const current = signals(point, motion, origin);
      bends.push([grasp.bend(base), ...current.slice(1)]);
      return current;
    });
    return { h, i, origin, base, values, bends };
  }
  let tracked = trackVertex();
  function resetVertex() {
    tracked = trackVertex();
    dirty = true;
    invalidate();
  }
  function trace(h, i) {
    const n = 234,
      path = [],
      bar = [];
    const u = new DataView(ego);
    for (let f = 0; f < n; f++) {
      const offset = (f * 2 + h) * 7380;
      const c = u.getUint8(offset + 5046 + i) >= 128;
      const strength = u.getUint16(offset + 5824 + 2 * i, true) / 65535;
      const x = ((f * 180) / (n - 1)).toFixed(2);
      path.push((f ? 'L' : 'M') + x + ' ' + (32 - 29 * strength).toFixed(2));
      if (c) bar.push('M' + x + ' 38h1');
    }
    return { path: path.join(''), bar: bar.join('') };
  }
  function pick(x, y) {
    const r = canvas.getBoundingClientRect();
    ray.setFromCamera({ x: ((x - r.left) * 2) / r.width - 1, y: 1 - ((y - r.top) * 2) / r.height }, camera);
    if (egoView && !ego) return;
    pin = null;
    if (soloPose) {
      const hit = rig.pick(x - r.left, y - r.top);
      if (egoView) {
        replayFinger = hit;
        dirty = true;
        invalidate();
        return;
      }
      pin = hit;
    }
    // Prefer projected signal markers over the dorsal face covering that signal.
    let best = 10;
    for (let k = 0; !egoView && k < 2; k++) {
      if (!hands[k].mesh.visible) continue;
      const geo = hands[k].geo;
      const { position, signal } = geo.attributes;
      for (let i = 0; i < 778; i++) {
        if (!signal.getX(i) && signal.getY(i) < 0.11) continue;
        const screen = world.localToWorld(offset.fromBufferAttribute(position, i)).project(camera);
        const d = Math.hypot(
          x - r.left - ((screen.x + 1) * r.width) / 2,
          y - r.top - ((1 - screen.y) * r.height) / 2,
        );
        if (d < best) {
          pin = { h: k, i };
          best = d;
        }
      }
    }
    if (!pin) {
      for (const hand of hands) hand.mesh.geometry.computeBoundingSphere();
      const hit = ray.intersectObjects(
        hands.map((hand) => hand.mesh).filter((mesh) => mesh.visible),
        false,
      )[0];
      if (hit) {
        const k = hands.findIndex((hand) => hand.mesh === hit.object);
        const local = hit.object.worldToLocal(hit.point.clone());
        const attr = hands[k].geo.attributes.position;
        const dist = (i) => offset.fromBufferAttribute(attr, i).distanceToSquared(local);
        const source = hands[k].geo.index.array;
        const n = 3 * Math.floor(hit.faceIndex / 4);
        const i = [source[n], source[n + 1], source[n + 2]].sort((a, b) => dist(a) - dist(b))[0];
        if (i < 778) pin = { h: egoView ? 1 - k : k, i };
      }
    }
    if (egoView && pin) pin.trace = trace(pin.h, pin.i);
    if (!egoView) tracked = pin ? trackVertex(pin.h, pin.i) : trackVertex();
    dirty = true;
    invalidate();
  }
  const spread = () => {
    const [a, b] = pointers.values();
    return Math.hypot(a[0] - b[0], a[1] - b[1]);
  };
  canvas.onpointerdown = (e) => {
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, [e.clientX, e.clientY]);
    if (pointers.size === 1) drag = [e.clientX, e.clientY];
    else {
      drag = null;
      pinch = spread();
    }
  };
  canvas.onpointermove = (e) => {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    pointers.set(e.pointerId, [e.clientX, e.clientY]);
    if (pointers.size > 1) {
      const d = spread();
      zoom = clamp((zoom * d) / Math.max(1, pinch), 0.63, 2.6);
      pinch = d;
      resize();
      return;
    }
    if (drag && Math.hypot(e.clientX - drag[0], e.clientY - drag[1]) > 4) drag = null;
    rotate((e.clientX - p[0]) * 0.008, (e.clientY - p[1]) * 0.008);
  };
  canvas.onpointerup = (e) => {
    if (drag) pick(e.clientX, e.clientY);
  };
  canvas.onlostpointercapture = (e) => {
    pointers.delete(e.pointerId);
    drag = null;
  };
  // Keep page scrolling available over the embedded viewer.
  function zoomBy(factor) {
    zoom = clamp(zoom * factor, 0.63, 2.6);
    resize();
  }
  canvas.onkeydown = (e) => {
    const d = { ArrowLeft: [-0.1, 0], ArrowRight: [0.1, 0], ArrowUp: [0, -0.1], ArrowDown: [0, 0.1] }[e.key];
    if (d) {
      e.preventDefault();
      rotate(...d);
    }
    if (e.key === 'Escape') {
      pin = replayFinger = null;
      if (!egoView) resetVertex();
      dirty = true;
      invalidate();
    }
  };
  function reset(isEgo) {
    pin = replayFinger = null;
    egoView = isEgo;
    if (!isEgo) replaySide = -1;
    const angles = isEgo ? replay.viewAngles(replaySide) : null;
    yaw = angles?.y ?? 0;
    pitch = angles?.x ?? 0.24;
    zoom = 1;
    resize();
  }
  async function loadEgo() {
    if (ego) return;
    const [buf, module, objects] = await Promise.all([
      fetch(new URL('./ego.bin', import.meta.url)).then((r) => r.arrayBuffer()),
      import('./replay.js'),
      import('./objects.js'),
    ]);
    if (buf.byteLength !== 234 * 2 * 7380) throw Error('Incomplete EHI sequence');
    replay = module;
    objectGuide = objects.createObjectGuide(world);
    frameHands = replay.replayFraming(buf, objectGuide.bounds);
    refineIndex = replay.indexSurface(wrap, data.finger);
    cuff = replay.createCuff(edge, rimCount);
    for (const hand of hands) {
      hand.interactionMaterial = hand.mesh.material;
      hand.replayMaterial = replay.replayMaterial();
    }
    ego = buf;
    dirty = true;
  }
  const coords = Array.from({ length: 841 }, () => V());
  let palmView = 0,
    poseView = 0,
    lastDraw = 0;
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const palm = V();
  const start = V(),
    end = V(),
    offset = V(),
    wing = V(),
    wrist = V(),
    center = V();
  const write = (attr, i, v) => attr.setXYZ(i, v.x, v.y, v.z);
  function draw(t, isEgo, frame, layers) {
    const token = (isEgo ? 'e' + frame : 's' + t) + layers.join('');
    if (!dirty && prev === token) return;
    dirty = false;
    prev = token;
    const [pose, sif, contact, response] = layers;
    const focusSif = sif && !pose && !contact && !response;
    const focusPose = pose && !sif && !contact && !response;
    soloPose = focusPose;
    const now = performance.now();
    const dt = Math.min(55, now - lastDraw);
    lastDraw = now;
    const targetPalm = +(!isEgo && !pose && !sif && (contact || response));
    const targetPose = +(!isEgo && focusPose);
    const easeView = 1 - Math.exp(-dt / 85);
    if (isEgo || reduceMotion.matches || Math.abs(targetPose - poseView) < 0.005) {
      poseView = targetPose;
    } else {
      poseView += (targetPose - poseView) * easeView;
      dirty = true;
      invalidate();
    }
    if (isEgo || reduceMotion.matches || Math.abs(targetPalm - palmView) < 0.01) {
      palmView = targetPalm;
    } else {
      palmView += (targetPalm - palmView) * easeView;
      dirty = true;
      invalidate();
    }
    const motion = grasp.sample(t);
    const { pressure, lift } = motion;
    const side = tracked.h === 1 ? 1 : -1;
    root.rotation.set(
      pitch - palmView * 0.035 - poseView * 0.06,
      yaw + side * palmView * 2.005 - (isEgo ? 0 : 0.12 * (poseView + palmView)),
      0,
      'XYZ',
    );
    root.scale.setScalar(1 + palmView * 0.48 + poseView * 0.1);
    root.position.set(25 * side * palmView, isEgo ? 0 : 4, 0);
    orb.visible = !isEgo && !focusPose;
    ball.orb.material.uniforms.glass.value = palmView;
    ball.orb.material.depthWrite = pose || (!contact && !response);
    ball.dotObj.visible = pose || (!contact && !response);
    ball.orb.visible = pose || targetPalm || (!contact && !response) || palmView > 0;
    ball.grid.visible = palmView < 0.98;
    ball.grid.material.opacity = 0.22 * (1 - palmView);
    world.position.set(0, lift * (isEgo ? 0 : 1), 0);
    rings.visible = orb.visible && palmView < 0.25;
    if (isEgo && !ego) return;
    let closest = Infinity,
      count = 0,
      peak = 0,
      probe = null;
    for (let h = 0; h < 2; h++) {
      const hand = hands[isEgo ? 1 - h : h];
      if (replay) hand.mesh.material = isEgo ? hand.replayMaterial : hand.interactionMaterial;
      const showHand = isEgo ? replaySide < 0 || replaySide === h : palmView < 0.25 || h === tracked.h;
      if (isEgo && !showHand) {
        for (const obj of [
          hand.mesh,
          hand.wire,
          hand.skeleton,
          hand.joints,
          hand.field,
          hand.ends,
          hand.markers,
          hand.glow,
        ])
          obj.visible = false;
        continue;
      }
      hand.mesh.visible = showHand;
      const { position, signal } = hand.geo.attributes;
      const byteOffset = (frame * 2 + h) * 7380;
      const xyz = isEgo ? new Int16Array(ego, byteOffset, 2523) : null;
      const prob = isEgo ? new Uint8Array(ego, byteOffset + 5046, 778) : null;
      const resp = isEgo ? new Uint16Array(ego, byteOffset + 5824, 778) : null;
      let touched = 0;
      if (isEgo) {
        for (let i = 0; i < 841; i++) replay.replayPoint(coords[i], xyz, i);
        if (h === 0) refineIndex(coords);
      } else {
        for (let i = 0; i < 799; i++) grasp.position(coords[i], i, h);
      }
      for (let i = 0; i < 778; i++) {
        const p = coords[i];
        write(position, i, p);
        const gap = isEgo ? 0 : Math.max(0, p.length() - data.radius);
        const c = isEgo ? +(prob[i] >= 128) : +(gap < 2);
        const strength = isEgo ? resp[i] / 65535 : responseAt(gap, pressure);
        const heat = isEgo ? Math.sqrt(strength) : strength;
        signal.setXYZ(i, contact ? c : 0, response ? heat : 0, 0);
        count += c;
        peak = Math.max(peak, strength);
        if (!isEgo) closest = Math.min(closest, gap);
        if (isEgo && !focusPose && pin && h === pin.h && i === pin.i)
          probe = { i, h, c, strength, point: p.clone(), trace: pin.trace };
        if (!isEgo && tracked.h === h && tracked.i === i) {
          const current = signals(p, motion, tracked.origin);
          probe = { i, h, point: p.clone(), gap: current[1], current, values: tracked.values };
        }
        if (c && contact) {
          write(hand.markers.geometry.attributes.position, touched++, p);
        }
      }
      if (!isEgo && focusPose && tracked.h === h) {
        const base = tracked.base;
        const bend = grasp.bend(base);
        Object.assign(probe, {
          pose: true,
          base,
          bend,
          point: coords[778 + base + 1].clone(),
          values: tracked.bends,
        });
        probe.current[0] = bend;
      }
      hand.markers.geometry.setDrawRange(0, touched);
      hand.markers.geometry.attributes.position.needsUpdate = true;
      if (palmView && h === tracked.h) {
        palm.set(0, 0, 0);
        for (let j = 778; j < 799; j++) palm.add(coords[j]);
        world.position.addScaledVector(palm, (-0.72 * palmView) / 21);
      }
      hand.markers.visible = showHand && contact;
      hand.glow.visible = !isEgo && showHand && response;
      // Signal overlays in replay are depth-tested against the visible skin.
      hand.markers.material.depthTest = isEgo;
      hand.field.material.depthTest = isEgo;
      hand.ends.material.depthTest = isEgo;
      hand.field.material.opacity = isEgo && !focusSif ? 0.6 : 0.95;
      hand.glow.material.uniforms.opacity.value = 0.79 - 0.47 * palmView;
      hand.markers.material.uniforms.alpha.value = isEgo ? 0.62 : 0.98 - 0.65 * palmView;
      if (!isEgo) {
        hand.mesh.material.uniforms.simulation.value = data.radius;
        hand.mesh.material.uniforms.tactile.value.set(+contact, response ? responseAt(0, pressure) : 0);
        hand.mesh.material.uniforms.pose.value = +pose + 0.46 * palmView;
      }
      hand.mesh.material.uniforms.xray.value = isEgo ? +focusPose : poseView;
      hand.wire.material.uniforms.weight.value = isEgo
        ? focusPose
          ? 0.042
          : 0.026
        : focusPose
          ? 0.048
          : 0.095;
      hand.wire.visible = showHand && pose;
      if (isEgo) {
        cuff(coords, h, position, signal);
      } else {
        center.set(0, 0, 0);
        edge.forEach((i) => center.add(coords[i]));
        center.divideScalar(ringSize);
        wrist.subVectors(coords[778], coords[787]).normalize();
        for (let n = 0; n < rimCount; n++) {
          const ratio = (n + 1) / rimCount;
          edge.forEach((index, j) => {
            const id = 778 + ringSize * n + j;
            offset
              .subVectors(coords[index], center)
              .multiplyScalar(1 + ratio * 0.13)
              .add(center)
              .addScaledVector(wrist, ratio * 46);
            write(position, id, offset);
            signal.setXYZ(id, 0, 0, ratio);
          });
        }
      }
      position.needsUpdate = signal.needsUpdate = true;
      hand.geo.computeVertexNormals();
      hand.mesh.geometry = !showHand ? hand.geo : hand.surface.update(isEgo ? 0 : data.radius, isEgo);
      const jointPos = hand.joints.geometry.attributes.position;
      const bonePos = hand.skeleton.geometry.attributes.position;
      for (let j = 0; j < 21; j++) {
        write(jointPos, j, coords[778 + j]);
        if (j) {
          write(bonePos, (j - 1) * 2, coords[778 + parent(j)]);
          write(bonePos, (j - 1) * 2 + 1, coords[778 + j]);
        }
      }
      jointPos.needsUpdate = bonePos.needsUpdate = true;
      hand.joints.visible = hand.skeleton.visible = showHand && pose && !focusPose && !isEgo;
      const lines = hand.field.geometry.attributes.position,
        endPos = hand.ends.geometry.attributes.position;
      let visible = 0;
      for (let i = 0; i < (isEgo ? 21 : sampleVertices.length); i++) {
        if (isEgo) {
          start.copy(coords[799 + i]);
          end.copy(coords[820 + i]);
        } else {
          start.copy(coords[sampleVertices[i]]);
          end.copy(start).setLength(data.radius);
        }
        const length = start.distanceTo(end);
        if (isEgo) closest = Math.min(closest, length);
        if (length < 2 || (!isEgo && length > (focusSif ? 68 : 46))) continue;
        offset.subVectors(start, end).normalize();
        wing
          .crossVectors(offset, axisZ)
          .normalize()
          .multiplyScalar(Math.min(focusSif ? 3.2 : 1.4, length * 0.22));
        offset.multiplyScalar(Math.min(focusSif ? 7 : 3.6, length * 0.43)).add(end);
        const k = visible * 6;
        write(lines, k, start);
        write(lines, k + 1, end);
        write(lines, k + 2, end);
        write(lines, k + 3, offset.add(wing));
        write(lines, k + 4, end);
        write(lines, k + 5, offset.addScaledVector(wing, -2));
        write(endPos, visible++, end);
      }
      lines.needsUpdate = endPos.needsUpdate = true;
      hand.field.geometry.setDrawRange(0, visible * 6);
      hand.ends.geometry.setDrawRange(0, visible);
      hand.field.visible = hand.ends.visible = showHand && sif;
    }
    let replayBend = null;
    if (isEgo && focusPose && replayFinger) {
      const { h, base } = replayFinger;
      const attr = hands[h].joints.geometry.attributes.position;
      const pivot = offset.fromBufferAttribute(attr, base + 1);
      start.fromBufferAttribute(attr, base).sub(pivot).negate();
      end.fromBufferAttribute(attr, base + 2).sub(pivot);
      if (start.lengthSq() && end.lengthSq())
        replayBend = { base, angle: T.MathUtils.radToDeg(start.angleTo(end)) };
    }
    objectGuide?.draw(frame, replaySide, isEgo && showObjects);
    if (isEgo) frameHands(world, root, frame, replaySide, hands, camera, zoom);
    else drawDetail(probe);
    renderer.render(scene, camera);
    rig.draw(focusPose ? hands : null, camera, isEgo ? replayFinger : tracked);
    if (probe) {
      const pt = world.localToWorld(probe.point).project(camera);
      probe.x = ((1 + pt.x) * canvas.clientWidth) / 2;
      probe.y = ((1 - pt.y) * canvas.clientHeight) / 2;
    }
    return { closest, count, peak, probe, replayBend };
  }
  function focusHand(side) {
    if (!egoView) return;
    replaySide = side;
    reset(true);
  }
  function showGuide(active) {
    showObjects = active;
    dirty = true;
    invalidate();
  }
  return { draw, reset, resetVertex, loadEgo, zoomBy, focusHand, showGuide };
}
