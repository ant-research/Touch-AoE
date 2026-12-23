import {Vector3,Line3} from '../ehi/three.module.min.js';

// Orthographic view of the homepage's MANO mesh. Use nearest phalanges
// to illustrate the 16 regions, not as a substitute for training masks.
export async function drawHand(canvas,select) {
  const [mesh,buffer] = await Promise.all([
    fetch(new URL('../ehi/grasp.json',import.meta.url)).then(r=>r.json()),
    fetch(new URL('../ehi/wrap.bin',import.meta.url)).then(r=>r.arrayBuffer())
  ]);
  const raw = new Int16Array(buffer,0,799*3);
  const points = Array.from({length:799},(_,i) => new Vector3(-raw[i*3+2],raw[i*3],-raw[i*3+1]));
  const zones = mesh.finger.map((base,i) => {
    if (!base) return 0;
    const distances = [0,1,2].map(k => new Line3(points[778+base+k],points[779+base+k])
      .closestPointToPoint(points[i],true,new Vector3()).distanceTo(points[i]));
    return 1 + 3*(base-1)/4 + distances.indexOf(Math.min(...distances));
  });
  const vertices = points.slice(0,778);
  const axis = new Vector3(0,0,1);
  for (const p of vertices) p.applyAxisAngle(axis,.17);
  const min = new Vector3(Infinity,Infinity,Infinity), max = min.clone().negate();
  vertices.forEach(p=>{min.min(p);max.max(p);});
  const light = new Vector3(-.45,-.75,1).normalize();
  const faces = mesh.faces.map(([a,b,c]) => {
    const u = vertices[a],v = vertices[b],w = vertices[c];
    const n = v.clone().sub(u).cross(w.clone().sub(u)).normalize();
    if (n.z < 0) n.negate();
    const region = zones[b] === zones[c] ? zones[b] : zones[a];
    return {u,v,w,region,z:u.z+v.z+w.z,shade:light.dot(n)};
  }).sort((a,b)=>a.z-b.z);
  const ctx = canvas.getContext('2d');
  function draw() {
    const width = canvas.width, height = canvas.height;
    const scale = .93*Math.min(width/(max.x-min.x),height/(max.y-min.y));
    const x = p => width/2 + (p.x-(min.x+max.x)/2)*scale;
    const y = p => height/2 + (p.y-(min.y+max.y)/2)*scale;
    ctx.clearRect(0,0,width,height);
    for(const face of faces) {
      const {u,v,w,region,shade} = face;
      const path = new Path2D();
      path.moveTo(x(u),y(u));path.lineTo(x(v),y(v));path.lineTo(x(w),y(w));path.closePath();
      face.path = path;
      const selected = region === +select.value;
      const value = (selected ? 49 : 52 + (region % 3)*5) + 16*shade;
      ctx.fillStyle = selected ? 'hsl(20 89% '+value+'%)' : 'hsl(204 33% '+value+'%)';
      ctx.strokeStyle = ctx.fillStyle;
      ctx.lineWidth = 1.3;
      ctx.stroke(path);ctx.fill(path);
      ctx.strokeStyle = 'rgba(235,249,255,.38)';
      ctx.lineWidth = .8;
      ctx.stroke(path);
    }
  }
  canvas.onclick = e => {
    const x = e.offsetX*canvas.width/canvas.clientWidth, y = e.offsetY*canvas.height/canvas.clientHeight;
    const hit = faces.findLast(face=>ctx.isPointInPath(face.path,x,y));
    if (hit) {
      select.value = hit.region;
      select.dispatchEvent(new Event('change'));
    }
  };
  select.addEventListener('change',draw);
  new ResizeObserver(() => {
    canvas.width = canvas.clientWidth*2;
    canvas.height = canvas.clientHeight*2;
    draw();
  }).observe(canvas);
}
