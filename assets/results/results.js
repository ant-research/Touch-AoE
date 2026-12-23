// Resolve Results media relative to this module.
const media = new URL('./media/', import.meta.url).href;
const $ = selector => document.querySelector(selector);
const all = selector => Array.from(document.querySelectorAll(selector));
const motionPreference=matchMedia('(prefers-reduced-motion: reduce)');
const reduced = () => motionPreference.matches;
function pressed(button, active) {
  button.setAttribute('aria-pressed', String(active));
}
function choose(id,onChange) {
  const buttons = all('#'+id+' button');
  function select(button) {
    buttons.forEach(b=>pressed(b,b===button));
    onChange(buttons.indexOf(button));
  }
  for(const button of buttons) button.onclick=()=>select(button);
  select(buttons.find(b=>b.getAttribute('aria-pressed')==='true'));
}
const fields=['RGB','Pose','SIF','Contact','Response'];

// Read aggregate results before the split columns are formatted for display.
const tables = all('#table-i ~ .res-table-wrap .res-table, #table-iv-d ~ .res-table-wrap .res-table');
const variants = $('#table-ii').parentElement.querySelector('.res-table');
const full = 'FeelFormer-Full', naive = 'FeelFormer-Naive';
function paperValue(table,method,column,split=0) {
  const row=Array.from(table.tBodies[0].rows).find(r=>r.cells[0].firstChild.textContent===method);
  return row.cells[column].textContent.split(' / ')[split];
}
// Table VII holds dual-view supervision fixed. Its runs differ from Table II.
const strips=[
  {id:'glove',title:'Geometry through gloves',source:'HumanTouch',count:'100 recordings',metric:'Wrist error',direction:'↓',
   unit:'mm',baseline:+paperValue(variants,naive,6),paired:+paperValue(variants,full,6),control:94.82,contrast:80.38,input:'RGB',reference:'Reference',
   note:'Calibrated joint positions',scenes:[
    ['Fruit beside a bowl',134,'50% 58%'],['Sorting items in a basket',718,'49% 75%'],['Grasping a basket handle',658,'62% 67%']]},
  {id:'bare',title:'Touch on edited bare hands',source:'Glove2Hand',count:'141 parent clips',metric:'Response cIoU',direction:'↑',
   unit:'%',baseline:+paperValue(variants,naive,8),paired:+paperValue(variants,full,8),control:24.38,contrast:25.35,input:'Edited RGB',reference:'Measured',
   note:'TouchScale · Original glove measurements',scenes:[
    ['Handling a green cloth',618],['Opening a tool case',269],['Reaching across a purple mat',175]]}
];
const appearance=new URL('./appearance/',import.meta.url).href;
const imageRoles=['rgb','reference','joint','pair'];
const labels=s=>[s.input,s.reference,'Original only','Paired views'];
const formatScore=(s,v)=>v.toFixed(2)+(s.unit==='%'?'%':' mm');
const difference=(start,end)=>(end>start?'+':'−')+Math.abs(end-start).toFixed(2);
const deltaUnit=s=>s.unit==='%'?'pp':'mm';
const framesFor=(s,row)=>imageRoles.map((role,c)=>
  `<span class="film-cell"><img loading="lazy" width="512" height="288" src="${appearance}${s.id}-${row+1}-${role}.webp"
     alt="${labels(s)[c]} · ${s.scenes[row][0]}"></span>`);
function stripMarkup(s,group){
  const maximum=Math.max(s.baseline,s.paired);
  const tracks=[[naive,s.baseline],[full,s.paired]].map(([method,value])=>
    `<div><dt>${method}</dt><dd>${formatScore(s,value)}</dd><i aria-hidden="true" style="--length:${100*value/maximum}%"></i></div>`).join('');
  return `<article class="film-study ${s.id}" aria-labelledby="${s.id}-study">
    <div class="film-copy">
      <div class="film-topic"><h4 id="${s.id}-study">${s.title}</h4><span>${s.source} · ${s.count.replaceAll(" ","&nbsp;")} · 10,000&nbsp;frames</span></div>
      <div class="film-gain"><strong>${difference(s.baseline,s.paired)} <small>${deltaUnit(s)}</small></strong><span>${s.metric} ${s.direction}</span></div>
      <dl class="film-tracks">${tracks}</dl>
    </div>
    <div class="film-comparison">
      <div class="film-columns">${labels(s).map((label,c)=>`<span>${label}</span>`).join('')}</div>
      <div class="film-frames">${s.scenes.map(([name,frame,center],row)=>
        `<button class="film-row" type="button" style="--center:${center||'center'}" data-row="${row}" data-group="${group}"
          aria-label="Enlarge ${name}, frame ${frame}" aria-haspopup="dialog">${framesFor(s,row).join('')}</button>`).join('')}</div>
      <div class="film-meta"><span>${s.note}</span>${group?'<span class="film-key"><i></i>Unobserved <b></b>Low to high</span>':'<span>Same frame across columns</span>'}</div>
    </div>
  </article>`;
}
$('#transfer-pairs').innerHTML=strips.map(stripMarkup).join('');
$('#contrast-effects').innerHTML=strips.map(s=>
  `<div class="contrast-label">
    <strong>${difference(s.control,s.contrast)} <small>${deltaUnit(s)}</small></strong>
    <div><b>${s.metric} ${s.direction}</b>
      <div class="contrast-numbers">
        <span>${formatScore(s,s.control)}</span>
        <svg viewBox="0 0 24 10" aria-label="to" role="img"><path d="M1 5h21m-4-4 4 4-4 4"/></svg>
        <span>${formatScore(s,s.contrast)}</span>
      </div>
    </div>
  </div>`).join('');

const inspector=$('#film-inspector');
let filmIndex=0;
function inspectFilm(index){
  const total=filmRows.length;
  filmIndex=(index+total)%total;
  const {group,row:scene}=filmRows[filmIndex].dataset;
  const row=Number(scene);
  const s=strips[group];
  inspector.scrollTop=0;
  $('#film-caption').textContent=s.scenes[row][0];
  $('#film-id').textContent=s.source+' · Frame '+s.scenes[row][1]+' · '+(filmIndex+1)+' / '+total;
  $('#film-large').innerHTML=framesFor(s,row).map((item,c)=>
    `<figure>${item}<figcaption>${labels(s)[c]}</figcaption></figure>`).join('');
  $('#film-hint').textContent=s.id==='glove'?'Reference from calibrated hand kinematics.':'TouchScale · Measured on the original gloves. Gray marks unobserved regions.';
  inspector.classList.toggle('bare',s.id==='bare');
  inspector.classList.remove('zoomed');
  pressed($('#film-zoom'),false);
}
function positionZoom(e){
  const cell=e.target.closest('.film-cell');
  if(!cell)return;
  const box=cell.getBoundingClientRect();
  const x=(e.clientX-box.left)/box.width;
  const y=(e.clientY-box.top)/box.height;
  e.currentTarget.style.setProperty('--look',`${100*x}% ${100*y}%`);
}
const filmRows=all('.film-row');
filmRows.forEach((row,i)=>{
  if(row.closest('.bare'))row.addEventListener('pointermove',positionZoom);
  row.onclick=()=>{inspectFilm(i);inspector.showModal();};
});
$('#film-large').addEventListener('pointermove',e=>{
  if(e.pointerType==='mouse'&&inspector.classList.contains('zoomed'))positionZoom(e);
});
$('#film-large').addEventListener('pointerdown',e=>{
  if(inspector.classList.contains('zoomed'))positionZoom(e);
});
$('#film-prev').onclick=()=>inspectFilm(filmIndex-1);
$('#film-next').onclick=()=>inspectFilm(filmIndex+1);
$('#film-close').onclick=()=>inspector.close();
$('#film-zoom').onclick=()=>{
  $('#film-large').style.setProperty('--look',inspector.classList.contains('bare')?'50% 34%':'50% 62%');
  pressed($('#film-zoom'),inspector.classList.toggle('zoomed'));
};
inspector.addEventListener('keydown',e=>{
  if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();inspectFilm(filmIndex+(e.key==='ArrowLeft'?-1:1));}
});
inspector.addEventListener('click',e=>{if(e.target===inspector)inspector.close();});
const gainObserver=new IntersectionObserver(entries=>{
  for(const {target,isIntersecting} of entries)if(isIntersecting){
    target.classList.add('in-view');
    gainObserver.unobserve(target);
  }
});
all('.film-study').forEach(block=>gainObserver.observe(block));

function stats(list) {
  return list.map(([name,value,ref])=>`<div><span>${name}</span><strong>${value}</strong><small>${ref}</small></div>`).join('');
}
function heldOut(label,table,column,ref,unit='%') {
  const value=method=>paperValue(tables[table],method,column,1)+unit;
  return [label,value(full),ref+' · '+value(ref)];
}
const datasets=[
  ['oakink2','OakInk2','Held-out geometry','Reference · Pose, SIF and geometric contact',[
    heldOut('SIF EPE ↓',0,4,'SIF-R50',' mm'),heldOut('SIF Acc@50 ↑',0,6,'SIF-R50'),heldOut('Proximity ADE ↓',1,1,'SIF-R50',' mm')]],
  ['opentouch','OpenTouch','Held-out touch','Reference · Measured contact and response',[
    heldOut('Contact AUROC ↑',2,1,naive),heldOut('Contact AP ↑',2,2,naive),heldOut('Contact AUPRC ↑',2,3,naive)]],
  ['egodex','EgoDex','In the wild','ARKit pose reference · No measured touch'],
  ['open-aoe','Open-AoE','In the wild','RGB only · Predictions without ground truth']
];
const base=new URL('../video/results/model-comparison/grid-v5/',import.meta.url).href;
const stage=$('#motion-gallery'), content=$('#gallery-content'), nav=$('#dataset-nav');
const play=$('#play-gallery'), scrub=$('#scrub-gallery'), tourButton=$('#tour');
let galleryVisible=false, playing=!reduced(), tour=!reduced();
let dataset=0, selected=-1, mode='overview', players=[], frame=0, started=0, elapsed=0;
let manifest;
const activePlayers=()=>selected<0?players:[players[selected]];
const first=()=>activePlayers()[0];
const byDataset=i=>manifest.clips.filter(c=>c.dataset===datasets[i][0]);
const timeText=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0');
const rowNames=['Reference','FeelFormer','TouchAnnotator','EgoTac'];
const tile=(i,row,col)=>`<canvas data-player="${i}" data-row="${row}" data-col="${col}" width="384" height="216" aria-label="${col?rowNames[row]+' ':''}${fields[col]}"></canvas>`;
const predictions=i=>fields.map((field,c)=>tile(i,c?1:0,c)).join('');
const fieldTitles=()=>`<div class="field-head">${fields.map(n=>`<span>${n}</span>`).join('')}</div>`;
const fail=message=>$('#gallery-error').textContent=message;
function paint(p) {
  if(p.video.seeking)return;
  const source=p.video.readyState>=2?p.video:p.poster;
  if(source===p.poster&&!source.naturalWidth) return;
  const [w,h]=manifest.tileSize;
  for(const canvas of p.tiles) {
    const ctx=canvas.getContext('2d');
    if(canvas.dataset.row==='full')ctx.drawImage(source,0,0,canvas.width,canvas.height);
    else ctx.drawImage(source,canvas.dataset.col*w,canvas.dataset.row*h,w,h,0,0,w,h);
  }
}
function wireTiles() {
  players.forEach((p,i)=>{
    p.tiles=all(`#gallery-content canvas[data-player="${i}"]`);
    paint(p);
  });
}
function makePlayer(clip) {
  const video=document.createElement('video');
  video.muted=true;
  video.playsInline=true;
  video.loop=true;
  video.preload='none';
  const p={clip,video,poster:new Image(),tiles:[],duration:clip.sourceFrameIds.length/clip.fps};
  p.poster.onload=()=>paint(p);
  p.poster.src=base+clip.poster;
  video.src=base+clip.video;
  video.onseeked=video.onloadeddata=()=>paint(p);
  video.onerror=()=>{if(players.includes(p))fail('Video unavailable. Showing its preview frame.');};
  return p;
}
function setTour(value) {
  tour=value; elapsed=0; started=0;
  pressed(tourButton,value);
  nav.style.setProperty('--progress','0%');
}
function updateTime() {
  const p=first();
  if(!p) return;
  const t=p.video.currentTime;
  scrub.value=Math.round(1000*t/p.duration);
  scrub.style.setProperty('--played',scrub.value/10+'%');
  $('#play-time').textContent=selected<0?'3 clips':timeText(t)+' / '+timeText(p.duration);
}
function tick(now) {
  frame=0;
  if(!playing || !galleryVisible || document.hidden) return;
  for(const p of activePlayers()) {
    const current=Math.floor(p.video.currentTime*p.clip.fps);
    if(current!==p.last){p.last=current;paint(p);}
  }
  if(tour && stage.getBoundingClientRect().top<innerHeight*.6 && !first().video.paused && first().video.readyState>=2) {
    if(started)elapsed+=Math.min(150,now-started);
    started=now;
    nav.style.setProperty('--progress',Math.min(100,elapsed/110)+'%');
    if(elapsed>=11000) return changeDataset((dataset+1)%datasets.length);
  }
  updateTime();
  frame=requestAnimationFrame(tick);
}
function playback() {
  cancelAnimationFrame(frame);
  started=0;
  const active=activePlayers();
  const run=playing && galleryVisible && !document.hidden;
  for(const p of players) {
    if(!run || !active.includes(p)) p.video.pause();
    else if(p.video.paused) p.video.play().catch(err=>{
      if(err.name==='NotAllowedError' && players.includes(p)){playing=false;playback();}
    });
  }
  play.textContent=playing?'Ⅱ':'▶';
  play.setAttribute('aria-label',playing?'Pause videos':'Play videos');
  if(run && players.length)frame=requestAnimationFrame(tick);
  updateTime();
}
// All views read the current frame of the same atlas. Reference availability
// comes from the recording, not from the presence of a tile in the MP4.
function inspectClip(i,clip){
  const refName=clip.referenceKind==='egodex_arkit'?'ARKit':clip.referenceFields.includes('response')?'Measured':'Reference';
  const panels=fields.map((name,col)=>{
    const hasRef=clip.referenceFields.includes(name.toLowerCase());
    return `<button type="button" class="inspect-field" data-focus="${col}" aria-pressed="false" aria-label="Enlarge ${name}">
      ${tile(i,col?1:0,col)}${hasRef?tile(i,0,col):''}
      <span class="field-tag">${name}${col?`<small>${hasRef?refName:'Prediction'}</small>`:''}</span>
      <svg viewBox="0 0 18 18" aria-hidden="true"><path d="M2 7V2H7M11 2H16V7M16 11V16H11M7 16H2V11"/></svg>
    </button>`;
  }).join('');
  return `<div class="inspect-panel">${panels}</div>
    <div class="inspect-tools"><span>FeelFormer <span class="focus-help">· Select a field to enlarge</span></span>
    ${clip.referenceFields.length?`<button id="hold-reference" aria-pressed="false">Hold for ${refName==='ARKit'?'ARKit':'reference'}</button>`:''}</div>`;
}
function holdReference(button){
  const show=on=>{
    content.classList.toggle('show-reference',on);
    pressed(button,on);
  };
  button.onpointerdown=e=>{
    if(e.button!==0 || !e.isPrimary)return;
    button.setPointerCapture(e.pointerId);
    show(true);
  };
  button.onpointerup=button.onpointercancel=button.onlostpointercapture=button.onblur=()=>show(false);
  // Suppress the emulated tap if the viewport moves during a reference hold.
  button.addEventListener('touchstart',e=>e.preventDefault(),{passive:false});
  button.oncontextmenu=e=>e.preventDefault();
  button.onkeydown=e=>{
    if(e.key===' ' || e.key==='Enter'){e.preventDefault();show(true);}
  };
  button.onkeyup=e=>{if(e.key===' ' || e.key==='Enter')show(false);};
}
function focusField(button){
  const zoom=button.getAttribute('aria-pressed')!=='true';
  const col=Number(button.dataset.focus);
  pressed(button,zoom);
  button.setAttribute('aria-label',zoom?'Show all fields':'Enlarge '+fields[col]);
  button.parentElement.classList.toggle('focused',zoom);
  $('.focus-help').textContent=zoom?'· Select again to restore':'· Select a field to enlarge';
  const hold=$('#hold-reference');
  if(hold)hold.hidden=zoom&&!first().clip.referenceFields.includes(fields[col].toLowerCase());
}
content.addEventListener('keydown',e=>{
  const field=$('.inspect-field[aria-pressed=true]');
  if(e.key==='Escape'&&field)focusField(field);
});
function comparison(i,clip){
  const has=name=>clip.referenceFields.includes(name);
  const methods=[[1,'FeelFormer'],[2,'TouchAnnotator'],[3,'EgoTac']];
  if(has('contact'))methods.unshift([0,has('response')?'Measured':'Geometric ref.']);
  // Only datasets with a pose reference need a separate geometry strip.
  const context=[[0,0,'RGB']];
  if(has('pose'))context.push([0,1,clip.referenceKind==='egodex_arkit'?'ARKit · Pose':'Reference · Pose'],[1,1,'FeelFormer · Pose']);
  if(has('sif'))context.push([0,2,'Reference · SIF'],[1,2,'FeelFormer · SIF']);
  const geometry=context.length>1;
  const scene=geometry?`<div class="scene-pairs" style="--columns:${context.length}">
    ${context.map(([r,c,name])=>`<figure class="${r===1?'ours':''}"><figcaption>${name}</figcaption>${tile(i,r,c)}</figure>`).join('')}
    </div>`:'';
  const contact=methods.map(([r,label])=>`<div class="touch-pair ${r===1?'ours':''}">
      <b>${label}</b>${tile(i,r,3)}
      ${r===0&&!has('response')?'<span class="unmeasured">Not measured</span>':tile(i,r,4)}
    </div>`).join('');
  return `<div class="compare-pane ${clip.dataset}">${scene}
    <div class="touch-line ${geometry?'':'with-input'}" style="--methods:${methods.length}">
      ${geometry?'':`<figure class="scene-rgb"><figcaption>RGB</figcaption>${tile(i,0,0)}</figure>`}
      <div class="touch-axis"><span>Contact</span><span>Response</span></div>
      ${contact}
    </div>
    <p>Response scales are normalized separately for each method.</p>
  </div>`;
}

function render() {
  const detail=selected>=0;
  const clip=first().clip;
  const [id,title,,refs,measures]=datasets[dataset];
  tourButton.disabled=detail;
  const tools=detail?`<div class="detail-nav">
    <button data-view="overview">← All three clips</button>
    <div class="switch">${['inspect','compare','grid'].map((v,i)=>`<button data-view="${v}" aria-pressed="${mode===v}">${['Inspect','Compare','Full grid'][i]}</button>`).join('')}</div>
    <span>${title} · 0${selected+1}</span></div>`:'';
  let body;
  if(!detail) {
    body=`<div class="gallery-cap"><b>FeelFormer</b>${fieldTitles()}</div>`+
    players.map((p,i)=>`<div class="motion-row">
      <div class="row-tools"><span>0${i+1}</span><button data-open="inspect" data-index="${i}">Inspect</button><button data-open="compare" data-index="${i}">Compare</button></div>
      <div class="film-strip">${predictions(i)}</div></div>`).join('');
  } else if(mode==='inspect') {
    body=inspectClip(selected,clip);
  } else if(mode==='compare') {
    body=comparison(selected,clip);
  } else {
    body=`<div class="full-view">${fieldTitles()}<aside>${[clip.referenceFields.length?(id==='egodex'?'ARKit':'Reference'):'RGB only','FeelFormer','TouchAnnotator','EgoTac'].map(n=>`<span>${n}</span>`).join('')}</aside>
    <canvas data-player="${selected}" data-row="full" width="1920" height="864" aria-label="Full comparison grid"></canvas></div>`;
  }
  content.classList.remove('show-reference');
  content.innerHTML=tools+body+(detail&&clip.id==='long-aoe-45'?'<button id="inspect-beans" class="text-action">Inspect this frame in 3D ↗</button>':'');
  const hold=$('#hold-reference');
  if(hold)holdReference(hold);
  $('#reference-note').textContent=refs;
  $('#gallery-stats').innerHTML=measures?`<div class="score-source">${title} · ${full} · Held-out test</div><div class="stats">${stats(measures)}</div>`:'';
  $('#gallery-stats').hidden=!measures;
  $('#previous').setAttribute('aria-label',detail?'Previous clip':'Previous dataset');
  $('#next').setAttribute('aria-label',detail?'Next clip':'Next dataset');
  wireTiles();
  playback();
}
function changeDataset(i) {
  for(const p of players){p.video.pause();p.video.removeAttribute('src');p.video.load();}
  dataset=i; selected=-1;mode='overview';
  fail('');
  setTour(tour);
  players=byDataset(i).map(makePlayer);
  Array.from(nav.children).forEach((b,j)=>pressed(b,j===i));
  render();
  if(!reduced() && content.animate)content.animate([{opacity:.35},{opacity:1}],{duration:300});
}
function navigate(delta) {
  if (!players.length) return;
  setTour(false);
  if(selected<0) changeDataset((dataset+delta+4)%4);
  else {selected=(selected+delta+3)%3;render();}
}
$('#previous').onclick=()=>navigate(-1);
$('#next').onclick=()=>navigate(1);
content.onclick=event=>{
  const button=event.target.closest('button');
  if(!button)return;
  setTour(false);
  if(button.id==='hold-reference')return;
  if(button.hasAttribute('data-focus')){focusField(button);return;}
  if(button.id==='inspect-beans') {
    playing=false;playback();
    document.dispatchEvent(new CustomEvent('inspect-frame',{detail:Math.min(233,Math.floor(first().video.currentTime*13))}));
    return;
  }
  mode=button.dataset.view||button.dataset.open;
  if(mode==='overview')selected=-1;
  else if(button.dataset.index)selected=Number(button.dataset.index);
  render();
  if(content.getBoundingClientRect().top<65)content.scrollIntoView({block:'start'});
};
play.onclick=()=>{playing=!playing;playback();};
scrub.oninput=()=>{
  setTour(false);
  const ratio=scrub.valueAsNumber/1000;
  for(const p of activePlayers()){
    if(p.video.readyState===0)p.video.preload='auto';
    p.video.currentTime=Math.min(p.duration-1/p.clip.fps,p.duration*ratio);
  }
  updateTime();
};
tourButton.onclick=()=>{setTour(!tour);if(tour) playing=true;playback();};
$('#enlarge').onclick=async()=>{
  if(document.fullscreenElement)await document.exitFullscreen();
  else if (document.fullscreenEnabled)await stage.requestFullscreen();
  else stage.classList.toggle('expanded');
};
async function setupGallery(){
  const response=await fetch(base+'showcase.json');
  if(!response.ok)throw Error('No manifest');
  manifest=await response.json();
  nav.innerHTML=datasets.map(([id,name,subtitle],i)=>`<button aria-pressed="false"><div><img src="${base+byDataset(i)[0].poster}" alt=""></div>
    <span>${name}<small>${subtitle}</small></span></button>`).join('');
  Array.from(nav.children).forEach((b,i)=>b.onclick=()=>{setTour(false);changeDataset(i);});
  setTour(tour);
  changeDataset(0);
  new IntersectionObserver(([entry])=>{
    galleryVisible=entry.isIntersecting;
    playback();
  }).observe(stage);
}
setupGallery().catch(()=>fail('Comparison videos could not be loaded.'));
// The validation replays and the held-out test curves use separate protocols.
const hands=[
  ['SharpaDex','8 h','2,500','620 test episodes','3D joint error','0.10+'],
  ['Xp-Teleop','32 h','1,000','106 test segments','Wrist & fingertip error','0.20+'],
  ['MedTac','32 h','1,000','168 test episodes',null,'0.20+']
];
// Paper examples first, followed by the two supplementary validation montages.
const recordings=[
  [0,'towel','Fold a towel','Fig. 1F'],
  [0,'sharpa','Empty a dustpan','Fig. 9'],
  [1,'packet','Regrasp a food packet','Fig. 9'],
  [1,'xp','Three manipulation clips','Additional'],
  [2,'medtac','Handle gauze','Additional']
];
const robotNav=$('#robot-source');
const robotTour=$('#robot-tour');
robotNav.innerHTML=recordings.map(([platform,asset,task,label])=>
  `<button type="button"><span class="robot-preview"><img src="${media}${asset}.webp" alt="" loading="lazy"></span>
    <span><small>${hands[platform][0]} · ${label}</small>${task}</span></button>`
).join('');
let recording=0,cycling=!reduced();
function setCycle(active){
  cycling=active;
  film.loop=!active;
  pressed(robotTour,active);
}
const film=$('#robot-replay');
let testPlatform=0,budget=4,data=[];
let inView=false,stopped=reduced(),packet=false;
const runRobot=$('#run-robot');
const robotSeek=$('#robot-controls input');
const fullRobot=$('#robot-film');
film.controls=false;
$('#robot-controls').hidden=false;
function robotTime(){
  runRobot.textContent=film.paused?'▶':'Ⅱ';
  runRobot.setAttribute('aria-label',film.paused?'Play robot comparison':'Pause robot comparison');
  const length=film.duration||0;
  robotSeek.value=length?film.currentTime/length*1000:0;
  robotSeek.style.setProperty('--played',robotSeek.value/10+'%');
  $('#robot-controls span').textContent=timeText(film.currentTime)+' / '+timeText(length);
}
runRobot.onclick=()=>{
  setCycle(false);
  stopped=!film.paused;
  if(packet) $('#packet details').open=false;
  packet=false;
  runFilm();
};
robotSeek.oninput=()=>{
  setCycle(false);
  if(film.duration) film.currentTime=film.duration*robotSeek.valueAsNumber/1000;
};
film.onclick=runRobot.onclick;
film.ontimeupdate=film.onloadedmetadata=film.onpause=film.onplay=robotTime;
$('#expand-robot').onclick=()=>{
  if (document.fullscreenElement) document.exitFullscreen();
  else if (document.fullscreenEnabled) fullRobot.requestFullscreen();
  else if (film.webkitEnterFullscreen) film.webkitEnterFullscreen();
  else fullRobot.classList.toggle('expanded');
};
function runFilm(){
  if(inView && !document.hidden && !stopped && !packet)film.play().catch(error=>{
    if(error.name==='NotAllowedError'){stopped=true;robotTime();}
  });
  else film.pause();
}
function showRobot(i){
  recording=i;
  const [platform,asset,task]=recordings[i];
  const [name,hours,updates,,,upper]=hands[platform];
  Array.from(robotNav.children).forEach((button,index)=>pressed(button,index===i));
  $('#robot-error').textContent='';
  $('#film-headers').innerHTML=(platform===2?'<span>Recording</span>':'')+
    `<span>Ground truth</span><span>Robot only</span><span>With video · ${hours}</span>`;
  $('#robot-film').dataset.dataset=asset;
  $('#replay-detail').textContent=`${name} · ${task} · Validation · ${updates} fine-tuning steps`;
  $('#sensor-legend').innerHTML=`Sensor response &nbsp; 0 <i class="sensor-scale"></i> ${upper}`;
  film.poster=`${media}${asset}.webp`;
  film.src=`${media}${asset}.mp4`;
  film.setAttribute('aria-label',`${name}, ${task}. Ground truth, robot only, and ${hours} of video pretraining.`);
  const extra=$('#packet');
  extra.hidden=asset!=='packet';
  extra.innerHTML=asset==='packet'?`<details><summary>Inspect Figure 9B · Packet regrasp</summary>
   <img loading="lazy" src="assets/img/arxiv-20261222/packet.webp" width="2008" height="864" alt="Xp-Teleop wrist, fingertip and tactile predictions with and without video pretraining alongside ground truth."></details>`:'';
  packet=false;
  if(extra.firstChild)extra.firstChild.ontoggle=()=>{packet=extra.firstChild?.open; if(packet)setCycle(false);runFilm();};
  runFilm();
}
function plot() {
  const [dataset,,,,metric]=hands[testPlatform];
  const rows=data.filter(row=>row[0]===dataset);
  if(!rows.length)return;
  const charts=metric?[[metric,6],['Active-site tactile MAE',7]]:[['Active-site tactile MAE',7]];
  $('#robot-charts').innerHTML=charts.map(([title,col])=>{
    const values=rows.map(r=>Number(r[col]));
    const format=v=>v.toFixed(col===6?2:3)+(col===6?' mm':'');
    const delta=100*(1-values[budget]/values[0]);
    const lo=Math.min(...values), hi=Math.max(...values);
    const xy=values.map((v,j)=>[62+106*j,17+99*(hi-v)/(hi-lo)]);
    const ticks=[hi,(hi+lo)/2,lo];
    const points=xy.map(p=>p.join(',')).join(' ');
    const tint=col===6?'#2d6187':'#136f71';
    return `<article>
      <div class="chart-head"><h4>${title} ↓</h4><b>${budget?delta.toFixed(1)+'% lower':'Robot only'}</b></div>
      <div class="chart-values">${budget?'<span>'+format(values[0])+'</span><i>→</i>':''}<strong>${format(values[budget])}</strong></div>
      <svg viewBox="0 0 516 154" role="img" aria-label="${dataset} · ${title} by EHI pretraining hours">
      <defs><linearGradient id="transfer-fill-${col}" x1="0" x2="0" y1="0" y2="1">
        <stop stop-color="${tint}" stop-opacity=".16"/><stop offset="1" stop-color="${tint}" stop-opacity=".015"/>
      </linearGradient></defs>
      <polygon points="62,122 ${points} 486,122" fill="url(#transfer-fill-${col})"/>
      ${ticks.map((v,j)=>`<path class="guide" d="M62 ${17+49.5*j}h424"/><text x="51" text-anchor="end" y="${21+49.5*j}">${v.toFixed(col===6?1:3)}</text>`).join('')}
      <polyline points="${points}"/>
      ${xy.map(([x,y],j)=>`<g data-hour="${j}" class="${j===budget?'chosen':''}"><title>${rows[j][1]} h · ${format(values[j])}</title>
      <rect x="${x-18}" y="0" width="36" height="154" fill="transparent"/>
      <circle cx="${x}" cy="${y}" r="${j===budget?6:4}"/><text x="${x}" y="144" text-anchor="middle">${rows[j][1]} h</text></g>`).join('')}</svg>
    </article>`;
  }).join('');
}
$('#robot-charts').onclick=e=>{
  const marker=e.target.closest('[data-hour]');
  if(marker)all('#hours button')[Number(marker.dataset.hour)].click();
};
fetch(media+'transfer.csv').then(r=>r.text()).then(text=>{
  data=text.trim().split(/\r?\n/).slice(1).map(row=>row.split(','));
  if(data.length!==15)throw Error('Incomplete results');
  plot();
}).catch(()=>$('#robot-charts').textContent='See Figure 9 for transfer metrics.');
choose('hours',i=>{budget=i;plot();});
$('#test-platform').innerHTML=hands.map(([name,,,split],i)=>
  `<button aria-pressed="${i===0}">${name}<small>${split}</small></button>`
).join('');
choose('test-platform',i=>{testPlatform=i;plot();});
Array.from(robotNav.children).forEach((button,i)=>button.onclick=()=>{
  setCycle(false);
  showRobot(i);
});
robotTour.onclick=()=>{
  setCycle(!cycling);
  if(cycling){
    if(packet) $('#packet details').open=false;
    packet=false;
    stopped=false;
    runFilm();
  }
};
film.onended=()=>{
  if(cycling && inView && !document.hidden && !stopped) showRobot((recording+1)%recordings.length);
};
film.onerror=()=>{
  $('#robot-error').textContent='Unable to load this replay. Select another recording or retry.';
  setCycle(false);
};
setCycle(cycling);
showRobot(0);
// Only run the validation replay while its video is visible.
new IntersectionObserver(([entry])=>{
  inView=entry.intersectionRatio>=0.4;
  runFilm();
},{threshold:0.4}).observe(film);

// Read the AoE split from the same tables shown below the charts.
function rankedScores(table,column,split){
  const lower=tables[table].rows[0].cells[column].textContent.includes('↓');
  const rows=Array.from(tables[table].tBodies[0].rows,row=>[
    row.cells[0].firstChild.textContent.trim(),
    parseFloat(row.cells[column].textContent.split('/')[split])
  ]).filter(([,value])=>Number.isFinite(value));
  rows.sort((a,b)=>lower?a[1]-b[1]:b[1]-a[1]);
  return {rows,lower};
}
const gtTracks=[
  {id:'geometry',title:'Geometry',source:'Motion capture',metrics:[
    ['SIF EPE',0,4,'mm','Mean error between predicted and true interaction endpoints.'],
    ['SIF Acc@50',0,6,'%','Share of predicted endpoints within 50 mm of the reference.'],
    ['Proximity ADE',1,1,'mm','Mean error in the distance from hand to object.']
  ]},
  {id:'tactile',title:'Tactile',source:'Sensor gloves',metrics:[
    ['Response vIoU',2,6,'%','Shared intensity (dark) divided by the full shaded area over time.'],
    ['Regional cIoU',3,1,'%','Frames active in both signals divided by frames active in either, per hand region.'],
    ['Contact AUPRC',2,3,'%','Area under the precision–recall curve, integrated using trapezoids.']
  ]}
];
const gtRoot=$('#gt-scores');
function setupRanking({id,title,source,metrics}){
  // Report the track's coverage, not the denominator for a particular score.
  const frames=Number($('#'+id+'-frames').textContent.replaceAll(',',''));
  const coverage=(frames/1e6).toFixed(2)+'M frames';
  const track=document.createElement('article');
  track.className='gt-track '+id;
  track.setAttribute('aria-labelledby','gt-'+id);
  track.innerHTML=`<header><h4 id="gt-${id}">${title}</h4><span>${source} · ${coverage}</span></header>
    <div class="gt-lead">
      <div class="gt-score" aria-live="polite" aria-atomic="true"></div>
      <figure class="gt-schematic" aria-label="${title} metric schematic">
        <canvas width="780" height="450" aria-hidden="true"></canvas>
        <figcaption>Schematic</figcaption>
      </figure>
    </div>
    <div class="gt-tabs" role="group" aria-label="${title} metric">
      ${metrics.map(([name])=>`<button type="button" aria-controls="ranks-${id}">${name}</button>`).join('')}
    </div>
    <ol class="gt-ranks" id="ranks-${id}"></ol>
    <div class="gt-caption"><p class="gt-conclusion"></p><a class="gt-table-link"></a></div>`;
  gtRoot.append(track);
  const list=track.querySelector('ol'), buttons=Array.from(track.querySelectorAll('button'));
  const score=track.querySelector('.gt-score'), caption=track.querySelector('.gt-conclusion');
  const entries=new Map();
  function select(index){
    if(buttons[index].getAttribute('aria-pressed')==='true')return;
    const [label,t,c,unit,description]=metrics[index];
    const {rows,lower}=rankedScores(t,c,2);
    const ours=rows.find(([n])=>n===full)[1];
    const maximum=Math.max(...rows.map(([,v])=>v));
    const animate=track.classList.contains('visible')&&!reduced();
    const positions=new Map(Array.from(list.children,e=>[e,e.getBoundingClientRect().top]));
    buttons.forEach((button,i)=>pressed(button,i===index));
    track.dataset.metric=index;
    if(id==='tactile'){
      const diagrams=[
        'Measured and predicted intensities over time. The darker area is their overlap.',
        'Active frames for a hand region. Intersection over union compares frames active in both signals with frames active in either.',
        'Precision versus recall. The shaded area is the integral under the curve.'
      ];
      track.querySelector('figure').setAttribute('aria-label','Schematic. '+diagrams[index]);
    }
    score.innerHTML=`<span>${full}<span class="gt-separator"> · </span><b>${label}</b></span>
      <strong>${ours.toFixed(2)}<small>${unit==='%'?'%':' mm'}</small></strong>
      <span class="gt-direction">${lower?'↓ Lower':'↑ Higher'} is better</span>
      <p>${description}</p>`;
    list.setAttribute('aria-label',label+' ranking, '+unit);
    for(const [method,entry] of entries)if(!rows.some(([n])=>n===method))entry.remove();
    rows.forEach(([method,v],i)=>{
      if(!entries.has(method)){
        const item=document.createElement('li');
        if(method===full)item.className='gt-ours';
        if(method===naive)item.className='gt-naive';
        item.innerHTML=`<span class="gt-name">${method}</span>
          <span class="gt-rail" aria-hidden="true"><i></i></span><b></b>`;
        entries.set(method,item);
      }
      const el=entries.get(method);
      el.querySelector('b').textContent=v.toFixed(2)+(unit==='%'?'%':' mm');
      el.style.setProperty('--value',100*v/maximum+'%');
      el.style.setProperty('--delay',i*48+'ms');
      list.append(el);
    });
    if(animate){
      for(const item of list.children){
        const top=positions.get(item);
        const dy=top===undefined?0:top-item.getBoundingClientRect().top;
        item.animate([{transform:'translateY('+dy+'px)',opacity:top===undefined?0:1},
                      {transform:'translateY(0)',opacity:1}],{duration:460,easing:'cubic-bezier(.2,.75,.2,1)'});
      }
    }
    const [leader,best]=rows[0], [runnerUp,second]=rows[1];
    const margin=Math.abs(best-second).toFixed(2);
    caption.textContent=best===second ? `${leader} ties ${runnerUp}.`
      : `${leader} leads ${runnerUp} by ${margin} ${unit==='%'?'percentage points':'mm'}.`;
    const link=track.querySelector('.gt-table-link');
    const heading=tables[t].getAttribute('aria-labelledby');
    link.href='#'+heading;
    link.textContent='Table '+heading.slice(6).toUpperCase().replace('-','.')+' ↓';
    track.drawMetric?.(index);
  }
  buttons.forEach((button,i)=>button.onclick=()=>select(i));
  select(0);
  return track;
}
const gtPanels=gtTracks.map(setupRanking);
const gtEntrance=new IntersectionObserver(entries=>{
  for(const e of entries)if(e.isIntersecting){
    e.target.classList.add('visible');
    e.target.replayDiagram?.();
    gtEntrance.unobserve(e.target);
  }
});
gtPanels.forEach(track=>gtEntrance.observe(track));
// A diagram is optional. Rankings remain available even if mesh loading fails.
import('./metric-diagrams.js').then(module=>module.mountDiagrams(gtPanels))
  .catch(()=>gtRoot.classList.add('no-schematics'));


document.addEventListener('visibilitychange',()=>{playback();runFilm();});
function motionChanged(){
  playing=!reduced();stopped=reduced();
  setCycle(playing);
  setTour(playing && selected<0);
  playback();runFilm();
}
if(reduced())motionChanged();
motionPreference.addEventListener('change',motionChanged);

// Keep the paper values and rank markup intact while aligning each split
// under its own heading. Missing values remain dashes, never zeros.
function alignSplits(table,labels,columns){
  const headings=Array.from(table.tHead.rows[table.tHead.rows.length-1].cells);
  const offset=table.tHead.rows.length===1?1:0;
  for(let col=1;col<=columns;col++){
    const heading=headings[col-1+offset];
    const parts=document.createElement('span');
    parts.className='split-values';
    for(const label of labels){
      const span=document.createElement('span');
      span.textContent=label;
      parts.append(span);
    }
    heading.append(parts);
    for(const row of table.tBodies[0].rows){
      const cell=row.cells[col];
      const values=cell.innerHTML.split(' / ');
      if(values.length!==labels.length)continue;
      const slots=parts.cloneNode(true);
      values.forEach((value,i)=>{
        const slot=slots.children[i];
        slot.innerHTML=value;
        slot.title=labels[i]+' · '+slot.textContent;
        // The GT ranking reads the underlying slash-separated values.
        if(i){
          const separator=document.createElement('span');
          separator.hidden=true;
          separator.textContent=' / ';
          slot.prepend(separator);
        }
      });
      cell.replaceChildren(slots);
    }
  }
}
tables.forEach(table=>alignSplits(table,['ID','OOD','AoE'],table.tHead.rows[0].cells.length-1));
alignSplits(variants,['ID','OOD'],5);

