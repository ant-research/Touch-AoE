import { Vector3, Quaternion, MathUtils } from './three.module.min.js';

const joint = 778;
const stride = (joint + 21) * 3;
export const parent = (j) => (j % 4 === 1 ? 0 : j - 1);
const ease = (a, b, t) => MathUtils.smootherstep(t, a, b);
const axisY = new Vector3(0, 1, 0);
const axisZ = new Vector3(0, 0, 1);
const rotations = [-1, 1].map((sign) =>
  new Quaternion()
    .setFromAxisAngle(axisY, 0.12)
    .multiply(new Quaternion().setFromAxisAngle(axisZ, 0.06 - sign * 0.32))
    .multiply(new Quaternion().setFromAxisAngle(axisY, sign * -0.21)),
);

// The baked poses include pose-dependent mesh deformation and joint centres.
// Both hands share one trajectory in object coordinates, mirrored before rotation.
export function createGrasp(data, buffer) {
  const wrap = new Int16Array(buffer);
  const last = wrap.length / stride - 1;
  if (last !== 32) throw Error('Incomplete hand motion');
  const motion = {};
  const weights = new Float64Array(4);
  const offsets = new Int32Array(4);
  function sample(t) {
    const phase = Math.min(t / 0.42, 1, (1 - t) / 0.245);
    motion.reach = 38 * (1 - ease(0.03, 0.9, phase));
    motion.pressure = ease(0.49, 0.62, t) * (1 - ease(0.676, 0.795, t));
    motion.lift = 10 * ease(0.54, 0.645, t) * (1 - ease(0.666, 0.755, t));
    // Catmull-Rom interpolation in hundredths of a millimetre.
    const f = phase * last;
    const k = Math.floor(f);
    const u = f - k,
      u2 = u * u,
      u3 = u * u2;
    weights[0] = (-u + 2 * u2 - u3) * 0.005;
    weights[1] = (2 - 5 * u2 + 3 * u3) * 0.005;
    weights[2] = (u + 4 * u2 - 3 * u3) * 0.005;
    weights[3] = (u3 - u2) * 0.005;
    for (let j = 0; j < 4; j++) offsets[j] = MathUtils.clamp(k + j - 1, 0, last) * stride;
    return motion;
  }
  function component(n) {
    return (
      weights[0] * wrap[offsets[0] + n] +
      weights[1] * wrap[offsets[1] + n] +
      weights[2] * wrap[offsets[2] + n] +
      weights[3] * wrap[offsets[3] + n]
    );
  }
  function local(p, i) {
    const n = i * 3;
    return p.set(component(n), component(n + 1), component(n + 2));
  }
  function position(p, i, h) {
    local(p, i);
    p.set((h === 0 ? -1 : 1) * (p.y + motion.reach), p.z, -p.x);
    if (i < joint && p.lengthSq() < data.radius ** 2) p.setLength(data.radius);
    return p.applyQuaternion(rotations[h]);
  }
  const a = new Vector3(),
    b = new Vector3(),
    pivot = new Vector3();
  function bend(base) {
    local(pivot, joint + base + 1);
    local(a, joint + base)
      .sub(pivot)
      .negate();
    local(b, joint + base + 2).sub(pivot);
    return MathUtils.radToDeg(a.angleTo(b));
  }
  function fingerFor(i) {
    if (data.finger[i]) return data.finger[i];
    // On the palm choose the closest metacarpal in a fixed reference pose.
    let best = Infinity,
      base = 5;
    for (let j = 1; j <= 17; j += 4) {
      const distance = a.fromArray(wrap, 3 * i).distanceToSquared(b.fromArray(wrap, 3 * (joint + j)));
      if (distance < best) {
        best = distance;
        base = j;
      }
    }
    return base;
  }
  return { sample, position, fingerFor, bend };
}
