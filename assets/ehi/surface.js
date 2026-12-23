import { BufferAttribute, BufferGeometry, Vector3 } from './three.module.min.js';

// Interpolate the skin for display. Keep all original vertices fixed.
// Four adjacent triangles share each source triangle's ID for picking and detail.
export function createSurface(source) {
  const count = source.attributes.position.count;
  const children = [],
    edges = [],
    lookup = new Map();
  const midpoint = (i, j) => {
    const key = Math.min(i, j) * count + Math.max(i, j);
    if (!lookup.has(key)) {
      lookup.set(key, count + edges.length);
      edges.push([i, j]);
    }
    return lookup.get(key);
  };
  const indices = source.index.array;
  for (let k = 0; k < indices.length; k += 3) {
    const a = indices[k],
      b = indices[k + 1],
      c = indices[k + 2];
    const ab = midpoint(a, b),
      bc = midpoint(b, c),
      ca = midpoint(c, a);
    children.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca);
  }
  const geometry = new BufferGeometry();
  geometry.setIndex(children);
  for (const attr of ['position', 'signal', 'normal']) {
    geometry.setAttribute(attr, new BufferAttribute(new Float32Array(3 * (count + edges.length)), 3));
  }
  const p = new Vector3(),
    q = new Vector3(),
    u = new Vector3(),
    v = new Vector3(),
    d = new Vector3();
  function update(radius, replay = false) {
    const { position, normal, signal } = source.attributes;
    const dst = geometry.attributes;
    for (const name of ['position', 'normal', 'signal']) {
      dst[name].array.set(source.attributes[name].array);
      dst[name].needsUpdate = true;
    }
    for (let k = 0; k < edges.length; k++) {
      const [i, j] = edges[k];
      p.fromBufferAttribute(position, i);
      q.fromBufferAttribute(position, j);
      u.fromBufferAttribute(normal, i);
      v.fromBufferAttribute(normal, j);
      d.subVectors(q, p);
      // Approximate a smooth edge with a cubic Hermite curve whose
      // endpoint tangents lie in the surface's two tangent planes.
      p.lerp(q, 0.5)
        .addScaledVector(u, -d.dot(u) / 8)
        .addScaledVector(v, d.dot(v) / 8);
      if (p.lengthSq() < radius * radius) p.setLength(radius);
      u.add(v).normalize();
      const n = count + k;
      dst.position.setXYZ(n, p.x, p.y, p.z);
      dst.normal.setXYZ(n, u.x, u.y, u.z);
      dst.signal.setXYZ(
        n,
        replay ? (signal.getX(i) + signal.getX(j)) * 0.5 : 0,
        replay ? (signal.getY(i) + signal.getY(j)) * 0.5 : 0,
        (signal.getZ(i) + signal.getZ(j)) * 0.5,
      );
    }
    return geometry;
  }
  return { geometry, update };
}
