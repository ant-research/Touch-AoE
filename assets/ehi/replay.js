import * as T from './three.module.min.js';

// The file stores camera-space left then right. Three.js looks down -Z.
// Keep the same rigid transform for the mesh, joints and both SIF endpoints.
export function replayPoint(p, xyz, i) {
  return p.set(xyz[3 * i] * 0.1, -xyz[3 * i + 1] * 0.1, -xyz[3 * i + 2] * 0.1);
}

export const viewAngles = (side) => new T.Euler(0.16, side < 0 ? 0 : side === 0 ? -0.95 : 0.95, 0);

function includePoint(size, p) {
  size.x = Math.max(size.x, Math.abs(p.x) + 10);
  size.y = Math.max(size.y, Math.abs(p.y + 9) + 10);
}

// Frame the hands around a short, symmetric window. A seek and a playback
// frame use the same view. No filtering is applied to the predictions.
export function replayFraming(buffer, guideBounds) {
  const sequence = Array.from({ length: 234 }, (_, frame) =>
    [0, 1].map((h) => {
      const xyz = new Int16Array(buffer, (frame * 2 + h) * 7380, 2523);
      const box = new T.Box3(),
        p = new T.Vector3();
      for (let i = 0; i < 841; i++) box.expandByPoint(replayPoint(p, xyz, i));
      return box;
    }),
  );
  const views = [-1, 0, 1].map((side) => {
    const guides = sequence.map((_, f) => guideBounds(f, side));
    const centers = sequence.map((pair, f) => {
      const box = side < 0 ? pair[0].clone().union(pair[1]) : pair[side].clone();
      for (const point of guides[f]) box.expandByPoint(point);
      return box.getCenter(new T.Vector3());
    });
    const rotation = new T.Quaternion().setFromEuler(viewAngles(side));
    const p = new T.Vector3();
    const frames = centers.map((_, f) => {
      const center = new T.Vector3();
      const n = side < 0 ? 7 : 2;
      for (let k = -n; k <= n; k++)
        center.addScaledVector(centers[T.MathUtils.clamp(f + k, 0, 233)], n + 1 - Math.abs(k));
      center.divideScalar((n + 1) ** 2);
      const size = side < 0 ? new T.Vector2(195, 116) : new T.Vector2(114, 104);
      for (let h = 0; h < 2; h++) {
        if (side >= 0 && h !== side) continue;
        const xyz = new Int16Array(buffer, (f * 2 + h) * 7380, 2523);
        for (let i = 0; i < 841; i++)
          includePoint(size, replayPoint(p, xyz, i).sub(center).applyQuaternion(rotation));
      }
      for (const point of guides[f]) includePoint(size, p.copy(point).sub(center).applyQuaternion(rotation));
      return { center, size };
    });
    // Anticipate fast reaches and ease back out of them. Limit the change
    // in framing to 1.4% per frame, including across the video loop.
    const total = frames.length;
    return frames.map(({ center }, f) => {
      const size = new T.Vector2();
      for (let k = -52; k <= 52; k++) {
        const candidate = frames[(f + k + total) % total].size;
        const weight = 1.014 ** -Math.abs(k);
        size.x = Math.max(size.x, candidate.x * weight);
        size.y = Math.max(size.y, candidate.y * weight);
      }
      return { center, size, guide: guides[f] };
    });
  });
  return (world, root, frame, side, hands, camera, zoom) => {
    const { center, size, guide } = views[side + 1][frame];
    world.position.copy(center).negate();
    // Leave extra room below the measured wrists for the display-only cuffs.
    const extent = size.clone();
    const p = new T.Vector3();
    for (const hand of hands) {
      if (!hand.mesh.visible) continue;
      const positions = hand.geo.attributes.position;
      for (let i = 0; i < 778; i++) {
        p.fromBufferAttribute(positions, i).sub(center).applyQuaternion(root.quaternion);
        includePoint(extent, p);
      }
    }
    for (const point of guide)
      includePoint(extent, p.copy(point).sub(center).applyQuaternion(root.quaternion));
    const scale = zoom * Math.min(camera.right / extent.x, camera.top / extent.y);
    root.scale.setScalar(scale);
    root.position.set(0, 9 * scale, 0);
  };
}

// Only the 16-vertex wrist boundary is extended. Neither the extension nor
// its interpolated vertices participate in the model's predictions or stats.
export function createCuff(edge, rings) {
  const center = new T.Vector3(),
    direction = new T.Vector3(),
    axis = new T.Vector3();
  const turn = new T.Quaternion(),
    point = new T.Vector3(),
    base = new T.Vector3();
  const steps = [0, 10, 26, 51, 86, 137, 196];
  return (coords, h, position, signal) => {
    center.set(0, 0, 0);
    for (const i of edge) center.add(coords[i]);
    center.divideScalar(edge.length);
    direction.subVectors(center, coords[778]).normalize();
    // Transition from the predicted wrist tangent towards the bottom of
    // the egocentric view, with a gradual change in cross-section.
    axis.set(h === 0 ? -0.31 : 0.31, -1, 0.21).normalize();
    base.copy(center);
    for (let n = 1; n <= rings; n++) {
      const distance = steps[n],
        delta = distance - steps[n - 1];
      const t = 1 - Math.exp(-distance / 32);
      const mid = 1 - Math.exp(-(distance - delta / 2) / 32);
      base.addScaledVector(direction, delta * (1 - mid)).addScaledVector(axis, delta * mid);
      turn.setFromUnitVectors(direction, axis).slerp(identity, 1 - t);
      for (let j = 0; j < edge.length; j++) {
        const id = 778 + (n - 1) * edge.length + j;
        point.subVectors(coords[edge[j]], center).applyQuaternion(turn);
        point.multiplyScalar(1 + 0.45 * (1 - Math.exp(-distance / 110))).add(base);
        position.setXYZ(id, point.x, point.y, point.z);
        signal.setXYZ(id, 0, 0, distance / steps[rings]);
      }
    }
  };
}
const identity = new T.Quaternion();

export function replayMaterial() {
  return new T.ShaderMaterial({
    uniforms: { xray: { value: 0 } },
    transparent: true,
    vertexShader: `
      attribute vec3 signal;
      varying vec3 n,field;
      void main(){
        n=normalMatrix*normal;
        field=signal;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      uniform float xray;
      varying vec3 n,field;
      void main(){
        vec3 N=normalize(n);
        float rim=pow(1.-abs(N.z),2.4);
        float key=max(0.,dot(N,normalize(vec3(-.52,.82,.57))));
        float fill=max(0.,dot(N,normalize(vec3(.85,-.33,.35))));
        float sheen=pow(max(0.,dot(N,normalize(vec3(-.28,.44,.86)))),16.);
        vec3 body=vec3(.115,.20,.31)+key*vec3(.46,.53,.58)+fill*vec3(.21,.28,.31);
        body+=vec3(.10,.15,.18)*sheen+vec3(.20,.33,.40)*rim;
        float aa=clamp(.55*fwidth(field.x),.035,.25);
        float contact=smoothstep(.5-aa,.5+aa,field.x);
        float strength=field.y;
        vec3 heat=mix(vec3(.92,.24,.12),vec3(1.,.62,.21),smoothstep(.12,.50,strength));
        heat=mix(heat,vec3(1.,.98,.78),smoothstep(.50,.92,strength));
        vec3 color=mix(body,vec3(1.,.69,.21)*(.78+.22*key),.78*contact);
        color=mix(color,heat*(.78+.22*key),smoothstep(.0,.34,strength)*.95);
        // Preserve the contact boundary when response heat overlays the fill.
        float edge=1.-smoothstep(0.,2.*aa,abs(field.x-.5));
        color=mix(color,vec3(1.,.84,.45),.56*edge);
        float fade=1.-smoothstep(.26,1.,field.z);
        float alpha=mix(1.,.28+.18*key+.32*rim,xray);
        gl_FragColor=vec4(color,alpha*fade);
      }`,
  });
}

// In this capture the left index mesh twists through itself between PIP and
// DIP. Re-skin only that strip in the predicted joint frames. The reference
// supplies cross-sections; the motion and segment lengths come from ego.bin.
export function indexSurface(wrap, finger) {
  const ref = new Int16Array(wrap, 0, 799 * 3);
  const at = (i) => new T.Vector3().fromArray(ref, i * 3).multiplyScalar(0.01);
  const rest = Array.from({ length: 799 }, (_, i) => at(i));
  const axis = new T.Vector3(),
    across = new T.Vector3(),
    normal = new T.Vector3();
  function basis(pts, j, mirror) {
    axis.subVectors(pts[j + 1], pts[j]);
    const length = axis.length();
    axis.normalize();
    across.subVectors(pts[787], pts[783]);
    normal.crossVectors(axis, across).normalize();
    across.crossVectors(normal, axis);
    if (mirror) normal.negate();
    return length;
  }
  const strip = [];
  const delta = new T.Vector3();
  for (let i = 0; i < 778; i++) {
    if (finger[i] !== 5) continue;
    let nearest = Infinity,
      s = 0;
    const bindings = [];
    for (let k = 0; k < 3; k++) {
      const j = 783 + k;
      const length = basis(rest, j, false);
      delta.subVectors(rest[i], rest[j]);
      const u = delta.dot(axis) / length;
      bindings.push([u, delta.dot(across), delta.dot(normal)]);
      const t = T.MathUtils.clamp(u, 0, 1);
      const d = delta.addScaledVector(axis, -length * t).lengthSq();
      if (d < nearest) {
        nearest = d;
        s = k + t;
      }
    }
    const weight = T.MathUtils.smoothstep(s, 0.48, 1) * (1 - T.MathUtils.smoothstep(s, 2.05, 2.47));
    if (weight > 0)
      strip.push({
        i,
        weight,
        bindings,
        blend: [
          1 - T.MathUtils.smoothstep(s, 0.72, 1.28),
          T.MathUtils.smoothstep(s, 0.72, 1.28) - T.MathUtils.smoothstep(s, 1.72, 2.28),
          T.MathUtils.smoothstep(s, 1.72, 2.28),
        ],
      });
  }
  const result = strip.map(() => new T.Vector3());
  return (coords) => {
    for (const p of result) p.set(0, 0, 0);
    for (let k = 0; k < 3; k++) {
      const j = 783 + k;
      const length = basis(coords, j, true);
      for (let n = 0; n < strip.length; n++) {
        const { bindings, blend } = strip[n];
        const [u, y, z] = bindings[k];
        delta
          .copy(coords[j])
          .addScaledVector(axis, u * length)
          .addScaledVector(across, y)
          .addScaledVector(normal, z);
        result[n].addScaledVector(delta, blend[k]);
      }
    }
    for (let n = 0; n < strip.length; n++) {
      const { i, weight } = strip[n];
      coords[i].lerp(result[n], weight);
    }
    // SIF anchor 7 is vertex 342 on this strip. Move the two endpoints
    // together so the recorded direction and magnitude remain unchanged.
    delta.subVectors(coords[342], coords[799 + 7]);
    coords[799 + 7].add(delta);
    coords[820 + 7].add(delta);
  };
}
