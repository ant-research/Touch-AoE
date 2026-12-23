import * as T from './three.module.min.js';
import track from './pod-track.js';

const v = (...xyz) => new T.Vector3(...xyz);
const ease = (a, b, t) => T.MathUtils.smootherstep(t, a, b);

// A curved, tapered husk with shallow lobes and a fine seam along each side.
const rings = 64,
  sides = 32;
function husk() {
  const positions = [],
    uv = [],
    indices = [];
  for (let i = 0; i <= rings; i++) {
    const t = i / rings,
      x = (t - 0.5) * 96;
    const radius = 15 * Math.pow(Math.sin(Math.PI * t), 0.47) * (1 - 0.065 * Math.cos(6 * Math.PI * t));
    for (let k = 0; k <= sides; k++) {
      const theta = (2 * Math.PI * k) / sides;
      positions.push(
        x,
        5 - 10 * (2 * t - 1) ** 2 + radius * Math.cos(theta),
        0.75 * radius * Math.sin(theta),
      );
      uv.push(t, k / sides);
      if (i && k) {
        const a = i * (sides + 1) + k,
          b = a - sides - 1;
        indices.push(b - 1, b, a, b - 1, a, a - 1);
      }
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// Every view uses the hand depth buffer. Do not project the far contour
// through the fingers or overwrite the depth used by signal markers.
function glass(bean) {
  return new T.ShaderMaterial({
    uniforms: { alpha: { value: 1 }, bean: { value: bean } },
    depthTest: true,
    transparent: true,
    depthWrite: false,
    vertexShader: `
      varying vec3 n;
      varying vec2 st;
      void main(){
        n=normalMatrix*normal;
        st=uv;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      uniform float alpha;
      uniform bool bean;
      varying vec3 n;
      varying vec2 st;
      void main(){
        vec3 N=normalize(n);
        float edge=pow(1.-abs(N.z),1.7);
        float glint=pow(max(0.,dot(N,normalize(vec3(-.32,.73,.59)))),18.);
        float seam=bean?0.:pow(abs(cos(st.y*6.283185)),96.);
        vec3 tint=bean?vec3(.77,.99,.64):vec3(.24,.92,.78);
        vec3 ink=mix(tint,vec3(.88,1.,.97),.60*edge+.27*glint);
        float opacity=(bean ? .155 : .075)+.71*edge+.22*glint+.24*seam;
        gl_FragColor=vec4(ink,alpha*opacity);
      }`,
  });
}

function guideMesh(geometry, bean) {
  const mesh = new T.Mesh(geometry, glass(bean));
  mesh.renderOrder = bean ? 4 : 5;
  return mesh;
}

function strengthAt(item, frame, side) {
  const duration = (a, b, c, d) => ease(a, b, frame) * (1 - ease(c, d, frame));
  const visibility = (opacity) => (side < 0 ? 1 : opacity[side]);
  // In frames 38–56 the hands sort a pile, without a single shared pod.
  const shell =
    (1 - ease(20, 25, frame) + duration(56, 60, 140, 145) + ease(157, 162, frame)) *
    visibility(item.podVisibility);
  const beans = (duration(17, 21, 35, 38) + duration(137, 141, 151, 155)) * visibility(item.beanVisibility);
  return { shell, beans };
}

export function createObjectGuide(world) {
  // A single time-indexed transform, independent of layers and camera.
  const frames = track.map(([x, y, z, dx, dy, dz, left, right, bx, by, bz, beanLeft, beanRight]) => ({
    center: v(x, y, z),
    direction: v(dx, dy, dz).normalize(),
    podVisibility: [left, right],
    beans: v(bx, by, bz),
    beanVisibility: [beanLeft, beanRight],
  }));
  const pod = new T.Group();
  const shell = guideMesh(husk(), false);
  pod.add(shell);
  const seed = new T.SphereGeometry(1, 32, 20);
  const kernel = guideMesh(seed, true);
  const loose = guideMesh(seed, true);
  const handful = new T.Group();
  for (let i = -1; i <= 1; i++) {
    const bean = kernel.clone();
    bean.scale.set(11, 8, 7);
    bean.position.set(i * 23, 4 - 2 * i * i, 0);
    pod.add(bean);
    const single = loose.clone();
    single.scale.set(11, 8, 7);
    single.position.set(i * 11, i === 0 ? 9 : -6, i * 5);
    single.rotation.z = i * 0.65;
    handful.add(single);
  }
  pod.visible = handful.visible = false;
  world.add(pod, handful);
  const axis = v(1, 0, 0);
  // Sample the silhouette once for the camera. Keep framing identical when
  // toggling the guide to allow direct comparisons on a paused frame.
  const hull = [];
  const points = shell.geometry.attributes.position;
  for (let i = 0; i < points.count; i += (sides + 1) * 8)
    for (let k = 0; k < sides; k += 4) hull.push(v().fromBufferAttribute(points, i + k));
  const looseHull = [v(22, 0, 0), v(-22, 0, 0), v(0, 17, 0), v(0, -16, 0), v(0, 0, 12), v(0, 0, -12)];
  for (const item of frames) {
    item.rotation = new T.Quaternion().setFromUnitVectors(axis, item.direction);
    item.podBounds = hull.map((p) => p.clone().applyQuaternion(item.rotation).add(item.center));
    item.beanBounds = looseHull.map((p) => p.clone().add(item.beans));
  }
  function bounds(frame, side) {
    const item = frames[frame];
    const alpha = strengthAt(item, frame, side);
    return (alpha.shell ? item.podBounds : []).concat(alpha.beans ? item.beanBounds : []);
  }
  function draw(frame, side, enabled) {
    pod.visible = handful.visible = false;
    if (!enabled) return;
    const item = frames[frame];
    const alpha = strengthAt(item, frame, side);
    pod.visible = alpha.shell > 0;
    pod.position.copy(item.center);
    pod.quaternion.copy(item.rotation);
    shell.material.uniforms.alpha.value = alpha.shell;
    const empty = ease(14, 20, frame) - ease(25, 37, frame) + ease(133, 140, frame) - ease(145, 157, frame);
    kernel.material.uniforms.alpha.value = alpha.shell * (1 - empty) * 0.8;
    handful.visible = alpha.beans > 0;
    handful.position.copy(item.beans);
    loose.material.uniforms.alpha.value = alpha.beans;
  }
  return { draw, bounds };
}
