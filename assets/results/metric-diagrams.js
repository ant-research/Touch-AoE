// Orthographic illustrations of the metrics, using the EHI viewer's neutral hand.
// Signals, vectors and the object are schematic, never sampled benchmark scores.
const ink='#425d70', blue='#175e88', copper='#a4552c';
const clamp=t=>Math.max(0,Math.min(1,t));
function line(ctx,points,color,width=1,dash=[]){
  ctx.beginPath();
  for(const [x,y] of points)ctx.lineTo(x,y);
  ctx.setLineDash(dash);
  ctx.lineWidth=width;
  ctx.strokeStyle=color;
  ctx.stroke();
  ctx.setLineDash([]);
}
function dot(ctx,[x,y],radius,color){
  ctx.beginPath();ctx.arc(x,y,radius,0,2*Math.PI);
  ctx.fillStyle=color;ctx.fill();
}
function text(ctx,label,x,y,color=ink){
  ctx.textAlign='center';
  ctx.font='550 11.5px system-ui, sans-serif';
  ctx.fillStyle=color;
  ctx.fillText(label,x,y);
}
function hand(ctx,mesh,project){
  const points=mesh.vertices.map(project);
  const faces=mesh.faces.map(f=>f.map(i=>points[i]));
  const depth=face=>face[0][2]+face[1][2]+face[2][2];
  faces.sort((a,b)=>depth(a)-depth(b));
  ctx.lineJoin='round';
  for(const face of faces){
    const [a,b,c]=face;
    const u=b.map((n,i)=>n-a[i]),v=c.map((n,i)=>n-a[i]);
    const nx=u[1]*v[2]-u[2]*v[1],ny=u[2]*v[0]-u[0]*v[2],nz=u[0]*v[1]-u[1]*v[0];
    const light=clamp((nz-.45*nx-.6*ny)*Math.sign(nz)/(Math.hypot(nx,ny,nz)||1)*.8);
    const rgb=[106+90*light,151+70*light,176+57*light].map(Math.round);
    ctx.beginPath();
    for(const [x,y] of face)ctx.lineTo(x,y);
    ctx.closePath();
    ctx.fillStyle='rgb('+rgb.join(',')+')';ctx.fill();
    ctx.strokeStyle=ctx.fillStyle;ctx.lineWidth=.4;ctx.stroke();
    ctx.strokeStyle='#1c5b8055';ctx.lineWidth=.29;ctx.stroke();
  }
  return points;
}
function geometry(ctx,mesh,metric){
  // A curved object grid. The reference is the closest surface point to the anchor.
  const project=([x,y,z])=>[73-x*.68,72-z*.69-(y-64)*.23,(-y+.32*z)*.68];
  const pts=hand(ctx,mesh,project);
  const anchor=pts.reduce((best,p)=>p[0]>best[0]&&p[1]<64?p:best,pts[0]);
  const [ax,ay]=anchor;
  const ref=[ax+53,ay],pred=metric===2?[ax+29,ay]:[ax+34,ay+44];
  const grid=(i,j)=>[ref[0]+.006*j*j+.8*i,ay+j-.32*i];
  ctx.save();
  const mask=ctx.createLinearGradient(178,0,259,0);
  mask.addColorStop(0,'#297c9c60');mask.addColorStop(1,'#297c9c00');
  for(let i=0;i<=90;i+=8){
    const p=[];
    for(let j=-60;j<=86;j+=2)p.push(grid(i,j));
    line(ctx,p,mask,i===0?1.5:.75);
  }
  for(let j=-56;j<=85;j+=8)line(ctx,[grid(0,j),grid(90,j)],mask,.75);
  ctx.restore();
  if(metric===1){
    dot(ctx,ref,40,'#16867d12');
    ctx.beginPath();ctx.arc(...ref,40,0,Math.PI*2);ctx.strokeStyle='#31938c';ctx.stroke();
    pred[1]=ay+23;
  }
  line(ctx,[anchor,ref],ink,1.4,[3,2]);
  line(ctx,[anchor,pred],blue,1.8);
  line(ctx,[ref,pred],copper,1.7,[2,2]);
  for(const [pt,color] of [[anchor,blue],[ref,ink],[pred,blue]]){
    dot(ctx,pt,5.3,'#fff');dot(ctx,pt,3.6,color);
  }
  text(ctx,'GT',ref[0]+5,ay-9);
  text(ctx,'Pred.',pred[0]-3,pred[1]+17,blue);
  if(metric===1)text(ctx,'50 mm',ref[0]+19,ay+55,'#207b76');
  else if(metric===0)text(ctx,'Error',ref[0]+15,ay+28,copper);
  else {
    line(ctx,[[ax,ay+36],[pred[0],ay+36]],blue,1.7);
    line(ctx,[[ax,ay+44],[ref[0],ay+44]],ink,1.4,[3,2]);
    text(ctx,'Distance',ax+25,ay+60);
  }
  return (ctx,t)=>{
    // Trace each vector from the same anchor, then measure the gap.
    const from=t<.62?anchor:ref;
    const u=t<.62?t/.62:(t-.62)/.38;
    for(const to of t<.62?[ref,pred]:[pred]){
      const point=from.map((v,i)=>v+(to[i]-v)*u);
      dot(ctx,point,6,t<.62?'#2c779432':'#c6744330');
      dot(ctx,point,2.3,t<.62?blue:copper);
    }
  };
}
// Metric schematics use illustrative signals, independent of benchmark scores.
function shade(ctx,points,color){
  ctx.beginPath();
  for(const [x,y] of points)ctx.lineTo(x,y);
  ctx.closePath();
  ctx.fillStyle=color;
  ctx.fill();
}
function label(ctx,value,x,y,color=ink,align='left'){
  ctx.textAlign=align;
  ctx.fillStyle=color;
  ctx.font='550 12.5px system-ui, sans-serif';
  ctx.fillText(value,x,y);
}
function tactile(ctx,metric){
  const left=13,right=248,top=32,bottom=118;
  const x=u=>left+u*(right-left),y=v=>bottom-v*(bottom-top);
  const teal='#137c7a',orange='#b45323';
  if(metric===1){
    // Example activity flags for one region after applying the response threshold.
    const measured=[0,1,1,1,1,0,0,1,1,1,0,0];
    const predicted=[0,0,1,1,1,1,0,0,1,1,1,0];
    const shared=measured.map((a,i)=>a&&predicted[i]);
    const union=measured.map((a,i)=>a||predicted[i]);
    const start=99,step=(right-start)/measured.length;
    const rows=[
      ['Measured',measured,teal],['Predicted',predicted,orange],
      ['Both',shared,'#395d79'],['Either',union,'#809bb0']
    ];
    label(ctx,'Region activity',left,17);
    rows.forEach(([name,flags,color],i)=>{
      const top=28+i*24;
      label(ctx,name,left,top+12,color);
      flags.forEach((on,j)=>{
        ctx.fillStyle=on?color:'#dbe4e9';
        ctx.fillRect(start+j*step,top,step-2,15);
      });
    });
    label(ctx,'Frames →',right,142,ink,'right');
    return (ctx,t)=>{
      const u=start+Math.floor(t*measured.length)*step;
      ctx.strokeStyle=ink;ctx.lineWidth=1.2;
      ctx.strokeRect(u-.5,25,step-1,93);
    };
  }
  for(const v of [.25,.5,.75,1])line(ctx,[[left,y(v)],[right,y(v)]],'#59798929',.8,[2,3]);
  line(ctx,[[left,top],[left,bottom],[right,bottom]],'#7f939f',1);
  if(metric===0){
    const peak=(u,m,w)=>Math.exp(-(((u-m)/w)**2));
    const signals=Array.from({length:121},(_,i)=>{
      const u=i/120;
      const measured=.95*peak(u,.27,.119)+.62*peak(u,.71,.14);
      const predicted=.67*peak(u,.36,.14)+.91*peak(u,.77,.117);
      return [x(u),y(measured),y(predicted)];
    });
    const curve=i=>signals.map(p=>[p[0],p[i]]);
    const shared=signals.map(([u,a,b])=>[u,Math.max(a,b)]);
    // min is the intersection, max is the union of the two response traces.
    const union=signals.map(([u,a,b])=>[u,Math.min(a,b)]);
    shade(ctx,[[left,bottom],...union,[right,bottom]],'#c28b5f27');
    shade(ctx,[[left,bottom],...shared,[right,bottom]],'#c2723b91');
    for(const [offset,color,name] of [[12,teal,'Measured'],[134,orange,'Predicted']]){
      line(ctx,[[offset,14],[offset+18,14]],color,2.4,color===teal?[4,2]:[]);
      label(ctx,name,offset+23,18,color);
    }
    line(ctx,curve(1),teal,2.2,[5,2]);
    line(ctx,curve(2),orange,2.3);
    ctx.fillStyle='#cf8c57';ctx.fillRect(left,133,12,9);
    label(ctx,'Overlap',left+17,142);
    label(ctx,'Time →',right,142,ink,'right');
    return (ctx,t)=>{
      const [u,a,b]=signals[Math.round(t*120)];
      line(ctx,[[u,top],[u,bottom]],'#22445673',.9);
      line(ctx,[[u,Math.max(a,b)],[u,bottom]],orange,2);
      dot(ctx,[u,a],3,teal);dot(ctx,[u,b],3,orange);
    };
  }
  // Connect successive precision–recall samples linearly for trapezoidal AUPRC.
  const hits=[1,1,1,0,1,0,1,0,0,1,0,1,0,0,0,0,1,0,0,0];
  const positives=hits.filter(Boolean).length;
  const markers=[[left,top]];
  let tp=0;
  hits.forEach((hit,i)=>{
    tp+=hit;
    markers.push([x(tp/positives),y(tp/(i+1))]);
  });
  shade(ctx,[[left,bottom],...markers,[right,bottom]],'#ca7c4138');
  line(ctx,markers,orange,2.25);
  for(const point of markers)dot(ctx,point,2.1,orange);
  label(ctx,'Precision ↑',left,19);
  label(ctx,'Recall →',right,142,ink,'right');
  return (ctx,t)=>{
    const p=markers[Math.floor(t*markers.length)];
    line(ctx,[[p[0],bottom],p,[left,p[1]]],'#9f4e30a0',1,[2,2]);
    dot(ctx,p,6,'#be6a2435');dot(ctx,p,3.5,orange);
  };
}


export async function mountDiagrams(panels){
  const asset=async file=>{
    const response=await fetch(new URL('../ehi/'+file,import.meta.url));
    if(!response.ok)throw Error('Missing EHI mesh');
    return response;
  };
  const [{faces},buffer]=await Promise.all([
    asset('grasp.json').then(r=>r.json()),asset('wrap.bin').then(r=>r.arrayBuffer())
  ]);
  const xyz=new Int16Array(buffer,0,778*3);
  const vertices=Array.from({length:778},(_,i)=>[0,1,2].map(c=>xyz[3*i+c]/100));
  panels.forEach(panel=>{
    const canvas=panel.querySelector('canvas'),ctx=canvas.getContext('2d');
    const layer=document.createElement('canvas');
    layer.width=canvas.width;layer.height=canvas.height;
    const base=layer.getContext('2d');
    base.scale(3,3);
    ctx.scale(3,3);
    const isGeometry=panel.classList.contains('geometry');
    let trace,frame;
    function paint(t){
      ctx.clearRect(0,0,260,150);
      ctx.drawImage(layer,0,0,260,150);
      if(t<1)trace(ctx,t);
    }
    panel.replayDiagram=()=>{
      cancelAnimationFrame(frame);
      const start=performance.now();
      function tick(now){
        const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches||document.body.classList.contains('quiet');
        const t=reduced?1:clamp((now-start)/1550);
        paint(t);
        if(t<1)frame=requestAnimationFrame(tick);
      }
      tick(start);
    };
    panel.drawMetric=index=>{
      base.clearRect(0,0,260,150);
      trace=isGeometry?geometry(base,{vertices,faces},index):tactile(base,index);
      paint(1);
      if(panel.classList.contains('visible'))panel.replayDiagram();
    };
    canvas.addEventListener('pointerenter',panel.replayDiagram);
    panel.drawMetric(Number(panel.dataset.metric));
    panel.classList.add('illustrated');
  });
}
