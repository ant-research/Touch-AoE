import { Vector3 } from './three.module.min.js';

const tips = [745, 317, 444, 556, 673];

// Draw the camera projection at CSS pixel widths, including on high-DPI screens.
export function createRig(canvas) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'ehi-rig');
  svg.setAttribute('aria-hidden', 'true');
  canvas.after(svg);
  const hands = [0, 1].map(() => {
    const joints = Array.from({ length: 21 }, () => new Vector3());
    const chains = tips.map(() => {
      const line = document.createElementNS(svg.namespaceURI, 'path');
      svg.append(line);
      return line;
    });
    const nodes = joints.map(() => {
      const node = document.createElementNS(svg.namespaceURI, 'circle');
      svg.append(node);
      return node;
    });
    return { joints, chains, nodes };
  });
  function draw(models, camera, selection) {
    svg.style.display = models ? 'block' : 'none';
    if (!models) return;
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    const size = Math.max(0.76, Math.min(1.15, w / 505));
    svg.style.setProperty('--bone', 2.65 * size + 'px');
    hands.forEach(({ joints, chains, nodes }, k) => {
      const model = models[k];
      const shown = model.mesh.visible;
      for (const element of [...chains, ...nodes]) element.style.visibility = shown ? 'visible' : 'hidden';
      const selected = selection?.h === k ? selection.base : -1;
      joints.forEach((v, j) => {
        v.fromBufferAttribute(model.joints.geometry.attributes.position, j)
          .applyMatrix4(model.mesh.matrixWorld)
          .project(camera);
        v.set(((1 + v.x) * w) / 2, ((1 - v.y) * h) / 2, v.z);
        const node = nodes[j];
        const active = selected > 0 && j >= selected && j < selected + 4;
        node.classList.toggle('active', active);
        node.setAttribute('cx', v.x);
        node.setAttribute('cy', v.y);
        node.setAttribute('r', size * (!j ? 5.4 : active ? 4.85 : 3.95));
      });
      const xy = (j) => joints[j].x + ' ' + joints[j].y;
      chains.forEach((path, f) => {
        const j = 1 + f * 4;
        path.classList.toggle('active', selected === j);
        path.setAttribute('d', 'M' + xy(0) + 'L' + [j, j + 1, j + 2, j + 3].map(xy).join(' '));
      });
    });
  }
  function pick(x, y) {
    let best = 16,
      hit = null;
    hands.forEach(({ joints }, h) => {
      if (hands[h].nodes[0].style.visibility === 'hidden') return;
      for (let j = 1; j <= 20; j++) {
        const p = joints[j];
        // A tap on the segment between two joints also selects that digit.
        const a = j % 4 === 1 ? p : joints[j - 1];
        const dx = p.x - a.x,
          dy = p.y - a.y;
        const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1)));
        const distance = Math.hypot(a.x + t * dx - x, a.y + t * dy - y);
        if (distance < best) {
          best = distance;
          const f = Math.floor((j - 1) / 4);
          hit = { h, i: tips[f], base: 1 + 4 * f };
        }
      }
    });
    return hit;
  }
  return { draw, pick };
}
