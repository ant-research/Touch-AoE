import * as T from './three.module.min.js';

// The side camera looks along a tangent. Its vertical axis is the exact
// vertex-to-sphere normal, so the projected gap has no foreshortening.
export function createDetail(renderer, canvas, hands, ball, radius) {
  const ctx = canvas.getContext('2d');
  const detail = new T.Scene();
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 1, 400);
  const surface = hands[0].mesh.clone();
  const localMesh = new T.BufferGeometry();
  surface.geometry = localMesh;
  const object = ball.orb.clone();
  object.material = object.material.clone();
  object.material.depthWrite = true;
  const grid = ball.grid.clone();
  detail.add(surface, object, grid);
  const center = new T.Vector3();
  const tangent = new T.Vector3();
  const buffer = new T.Vector2();
  const viewport = new T.Vector4();
  const axis = new T.Vector3();
  const knuckle = new T.Vector3();
  let activeTrack;
  let finger;

  // Keep adjacent fingers from obscuring the probe when looking along the palm.
  function selectPatch(hand, probe) {
    for (const [key, attribute] of Object.entries(hand.surface.geometry.attributes)) {
      localMesh.setAttribute(key, attribute);
    }
    const indices = hand.geo.index.array;
    const patch = new Set([probe.i]);
    for (let ring = 0; ring < 9; ring++) {
      const next = new Set();
      for (let j = 0; j < indices.length; j += 3) {
        const [a, b, c] = indices.subarray(j, j + 3);
        if (patch.has(a) || patch.has(b) || patch.has(c)) {
          next.add(a).add(b).add(c);
        }
      }
      next.forEach((index) => patch.add(index));
    }
    const faces = [];
    for (let j = 0; j < indices.length; j += 3) {
      const [a, b, c] = indices.subarray(j, j + 3);
      if (patch.has(a) && patch.has(b) && patch.has(c))
        faces.push(...hand.surface.geometry.index.array.subarray(j * 4, j * 4 + 12));
    }
    localMesh.setIndex(faces);
    const joints = hand.joints.geometry.attributes.position;
    let minimum = Infinity;
    for (let i = 1; i <= 20; i++) {
      const distance = knuckle.fromBufferAttribute(joints, i).distanceToSquared(probe.point);
      if (distance < minimum) {
        minimum = distance;
        finger = Math.floor((i - 1) / 4) * 4 + 1;
      }
    }
    activeTrack = probe.values;
  }

  return (probe) => {
    const hand = hands[probe.h];
    if (probe.pose) {
      drawFinger(ctx, hand.joints.geometry.attributes.position, probe.base, probe.bend, probe.h === 1);
      return;
    }
    if (activeTrack !== probe.values) selectPatch(hand, probe);
    surface.material = hand.mesh.material;
    camera.up.copy(probe.point).normalize();
    center.copy(camera.up).multiplyScalar(radius + probe.gap / 2);
    // Look across the fingers. Keep the camera stable even for pole selections.
    const joints = hand.joints.geometry.attributes.position;
    axis.fromBufferAttribute(joints, finger).sub(knuckle.fromBufferAttribute(joints, finger + 3));
    tangent.crossVectors(axis, camera.up);
    if (tangent.lengthSq() < 0.001) tangent.set(1, 0, 0).cross(camera.up);
    camera.position.copy(center).addScaledVector(tangent.normalize(), 160);
    camera.lookAt(center);
    const span = 38 + probe.gap * 1.25;
    camera.left = camera.bottom = -span / 2;
    camera.right = camera.top = span / 2;
    camera.updateProjectionMatrix();

    // Reuse the main WebGL context, copying this pass before drawing the full view.
    renderer.getDrawingBufferSize(buffer);
    renderer.getViewport(viewport);
    const size = Math.min(buffer.x, buffer.y, canvas.width);
    if (!size) return;
    const side = size / renderer.getPixelRatio();
    surface.material.uniforms.detail.value = true;
    surface.material.uniforms.anchor.value.copy(probe.point);
    renderer.setViewport(0, 0, side, side);
    renderer.render(detail, camera);
    surface.material.uniforms.detail.value = false;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(renderer.domElement, 0, buffer.y - size, size, size, 0, 0, canvas.width, canvas.height);
    renderer.setViewport(viewport);
    probe.gapFraction = probe.gap / span;
  };
}

// A finger-local orthographic projection. The first two phalanges define
// the plane so the angle at their shared joint is exact, even after orbiting.
function drawFinger(ctx, positions, base, degrees, mirror) {
  const [root, pivot, distal, tip] = Array.from({ length: 4 }, (_, i) =>
    new T.Vector3().fromBufferAttribute(positions, base + i),
  );
  const forward = pivot.clone().sub(root).normalize();
  const down = distal.clone().sub(pivot);
  down.addScaledVector(forward, -down.dot(forward)).normalize();
  const angle = -Math.PI / 7;
  const chain = [root, pivot, distal, tip].map((v) => {
    const d = v.clone().sub(pivot);
    return new T.Vector2(d.dot(forward), d.dot(down)).rotateAround({ x: 0, y: 0 }, angle);
  });
  const compact = ctx.canvas.clientWidth < 155;
  const scale =
    (compact ? 375 : 350) / (root.distanceTo(pivot) + pivot.distanceTo(distal) + distal.distanceTo(tip));
  const [first, mid, , last] = chain;
  const center = first.clone().lerp(last, 0.5);
  const origin = new T.Vector2(240, compact ? 265 : 271);
  chain.forEach((v) => v.sub(center).multiplyScalar(scale).add(origin));
  ctx.save();
  ctx.clearRect(0, 0, 480, 480);
  if (mirror) {
    ctx.translate(480, 0);
    ctx.scale(-1, 1);
  }
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.translate(mid.x, mid.y);
  const sweep = T.MathUtils.degToRad(degrees);
  ctx.rotate(angle);
  ctx.strokeStyle = '#abcff6aa';
  ctx.lineWidth = 2.5;
  ctx.setLineDash([6, 9]);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(170, 0);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.arc(0, 0, 76, 0, sweep);
  ctx.fillStyle = '#57c4ff38';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, 0, 76, 0, sweep);
  ctx.strokeStyle = '#65d6ff';
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.beginPath();
  ctx.setTransform(mirror ? -1 : 1, 0, 0, 1, mirror ? 480 : 0, 0);
  chain.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  ctx.lineJoin = 'round';
  ctx.lineWidth = 11;
  ctx.strokeStyle = '#b3e6ff';
  ctx.shadowColor = '#46abff';
  ctx.shadowBlur = 18;
  ctx.stroke();
  ctx.shadowBlur = 0;
  const labels = base === 1 ? ['CMC', 'MCP', 'IP', 'Tip'] : ['MCP', 'PIP', 'DIP', 'Tip'];
  ctx.font = compact ? 'bold 44px sans-serif' : 'bold 26px sans-serif';
  ctx.textAlign = 'center';
  chain.forEach((p, i) => {
    ctx.beginPath();
    ctx.arc(p.x, p.y, i === 1 ? 17 : 12, 0, 2 * Math.PI);
    ctx.strokeStyle = i === 1 ? '#6edcff' : '#d3efff';
    ctx.lineWidth = 6;
    ctx.fillStyle = i === 1 ? '#c4f5ff' : '#12283e';
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = i === 1 ? '#7ee1ff' : '#d2e8f9';
    if (!compact || i === 1) {
      ctx.save();
      ctx.translate(p.x, i === 1 ? p.y - 40 : p.y + 58);
      if (mirror) ctx.scale(-1, 1);
      ctx.fillText(labels[i], 0, 0);
      ctx.restore();
    }
  });
  ctx.restore();
}
