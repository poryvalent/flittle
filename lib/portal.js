// The catalogue deliberately owns only two video decoders. Destination renderers
// start after native navigation, not in five hidden WebGL canvases.
const root = document.querySelector('.experience');
const portal = document.querySelector('#portal');
const canvas = document.querySelector('#portal-canvas');
const ctx = canvas.getContext('2d', { alpha: true });
const bg = document.querySelector('#background-film');
const arrival = document.querySelector('#arrival-film');
const status = document.querySelector('.loading-status');
const motionButton = document.querySelector('.motion-toggle');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const finePointer = matchMedia('(hover: hover) and (pointer: fine)');
const entries = {
  'dev-shop': { number:'01', title:'Dev Shop', caption:'Ideas, engineered.', kicker:'FROM AMBITION TO SOMETHING REAL', description:'The product you need. The systems behind it. One team to take it from the first sketch to the next release.', tags:'Products · Platforms · Internal tools', href:'/studio.html?view=dev-shop', poster:'/assets/portal/earth.jpg', film:'/assets/portal/earth.mp4' },
  quantitative: { number:'02', title:'Quantitative<br>Analysis', caption:'Find the signal.', kicker:'A CLEARER VIEW OF WHAT COMES NEXT', description:'Follow the competition. Connect the numbers. Turn scattered market signals into your next informed move.', tags:'Rival Watch · Tracking · Decision models', href:'/quantitative/', poster:'/assets/portal/mercury.jpg' },
  synthetic: { number:'03', title:'Synthetic<br>Customers', caption:'Meet the what-ifs.', kicker:'MORE PERSPECTIVES. BEFORE THE BIG DECISION.', description:'Put ideas in front of simulated audiences. Explore their objections, sharpen your questions, then test with real people.', tags:'AI personas · Concept tests · Panels', href:'/synthetic/', poster:'/assets/portal/venus.jpg', film:'/assets/portal/venus.mp4' },
  portfolio: { number:'04', title:'Our Work', caption:'A few things we’ve made.', kicker:'THE IDEAS WE BROUGHT TO LIFE', description:'A constellation of products, platforms and ambitious collaborations. Step closer to see the thinking behind each one.', tags:'Selected projects · Design & engineering', href:'/studio.html?view=portfolio', poster:'/assets/portal/arrival.jpg', film:'/assets/portal/arrival.mp4' },
  connect: { number:'05', title:'Say Hello', caption:'Good things start here.', kicker:'BRING YOUR NEXT BIG WHAT IF', description:'A half-formed idea, a difficult problem, a new direction. There is room for all of it. Let’s make something together.', tags:'A conversation with Flittle', href:'/studio.html?view=connect', poster:'/assets/village-day-v1.png' }
};
let selected = new URL(location.href).searchParams.get('destination');
if (!entries[selected]) selected = 'dev-shop';
let sceneImage = new Image(), sceneVideo = null, generation = 0;
let width = innerWidth, height = innerHeight, rect, expansion = 0, maskScale = 0;
let rotX = 0, rotY = 0, targetX = 0, targetY = 0;
let busy = false, booting = true, animation = null, frame = 0, previous = 0, lastPaint = 0;
let paused = reduced.matches, movieReady = false;
let cursorX = -100, cursorY = -100, cursorTargetX = -100, cursorTargetY = -100;
const cursor = document.querySelector('.cursor');
const waitFrame = () => new Promise(resolve => requestAnimationFrame(resolve));
const ease = t => t < .5 ? 4*t*t*t : 1-Math.pow(-2*t+2,3)/2;
function storageRead(key) { try { return sessionStorage.getItem(key); } catch { return null; } }
function storageWrite(key,value) { try { sessionStorage.setItem(key,value); } catch {} }
function resize() {
  width = root.clientWidth; height = root.clientHeight;
  const dpr = Math.min(devicePixelRatio || 1, 1.75, Math.sqrt(2200000/(width*height)));
  canvas.width = Math.round(width*dpr); canvas.height = Math.round(height*dpr);
  ctx?.setTransform(dpr,0,0,dpr,0,0);
  const bounds = root.getBoundingClientRect();
  const r = portal.getBoundingClientRect();
  rect = {x:r.x-bounds.x,y:r.y-bounds.y,width:r.width,height:r.height};
  draw();
}
function cover(media) {
  const mw = media.videoWidth || media.naturalWidth, mh = media.videoHeight || media.naturalHeight;
  if (!mw || !mh) return;
  const scale = Math.max(width/mw,height/mh);
  ctx.drawImage(media,(width-mw*scale)/2,(height-mh*scale)/2,mw*scale,mh*scale);
}
function path() {
  const e = expansion, scale = e ? 1 : maskScale;
  const w = (rect.width+(width-rect.width)*e)*scale;
  const h = (rect.height+(height-rect.height)*e)*scale;
  const cx = rect.x+rect.width/2+(width/2-rect.x-rect.width/2)*e;
  const cy = rect.y+rect.height/2+(height/2-rect.y-rect.height/2)*e;
  const r = Math.min(90*(1-e)*scale,w/2,h/2);
  const ax = rotX*(1-e)*Math.PI/180, ay = rotY*(1-e)*Math.PI/180;
  ctx.beginPath(); let first = true;
  for (const [x,y,a,b] of [[w/2-r,-h/2+r,-Math.PI/2,0],[w/2-r,h/2-r,0,Math.PI/2],[-w/2+r,h/2-r,Math.PI/2,Math.PI],[-w/2+r,-h/2+r,Math.PI,Math.PI*1.5]]) {
    for (let i=0;i<=10;i++) {
      const angle = a+(b-a)*i/10, px = x+Math.cos(angle)*r, py = y+Math.sin(angle)*r;
      const z = px*Math.sin(ay)-py*Math.sin(ax), p = 850/(850+z);
      const sx = cx+px*Math.cos(ay)*p, sy = cy+py*Math.cos(ax)*p;
      if(first){ctx.moveTo(sx,sy);first=false;}else ctx.lineTo(sx,sy);
    }
  }
  ctx.closePath();
}
function draw() {
  if(!ctx || !rect) return;
  ctx.clearRect(0,0,width,height);
  if(maskScale < .001 && expansion===0) return;
  path(); ctx.save(); ctx.clip();
  const fallback=ctx.createRadialGradient(width*.5,height*.7,0,width*.5,height*.7,width*.55);
  fallback.addColorStop(0,'#446273');fallback.addColorStop(.35,'#192632');fallback.addColorStop(1,'#030303');
  ctx.fillStyle=fallback; ctx.fillRect(0,0,width,height);
  cover(sceneVideo && movieReady ? sceneVideo : sceneImage);
  ctx.restore();
  if(expansion < .99) { ctx.strokeStyle=`rgba(255,255,255,${.32*(1-expansion)})`; ctx.lineWidth=1; ctx.stroke(); }
}
function animate(set,duration) {
  if(reduced.matches){set(1);draw();return Promise.resolve();}
  return new Promise(resolve => { animation={set,duration,start:performance.now(),resolve}; startLoop(); });
}
function tick(now) {
  frame=0;
  if(document.hidden) return;
  const dt=Math.min(40,now-(previous||now));previous=now;
  const moving = Math.abs(targetX-rotX)+Math.abs(targetY-rotY)>.01;
  rotX+=(targetX-rotX)*Math.min(1,dt*.009);rotY+=(targetY-rotY)*Math.min(1,dt*.009);
  if(animation){ const t=Math.min(1,(now-animation.start)/animation.duration);animation.set(ease(t));if(t===1){const done=animation;animation=null;done.resolve();} }
  // Video frames need at most 30 paints/s; pointer tilt/expansion remain 60 fps.
  if(moving || animation || now-lastPaint>32){draw();lastPaint=now;}
  cursorX+=(cursorTargetX-cursorX)*.22;cursorY+=(cursorTargetY-cursorY)*.22;
  cursor.style.transform=`translate3d(${cursorX}px,${cursorY}px,0)`;
  if(animation || moving || (!paused && !booting && sceneVideo && !sceneVideo.paused && movieReady) || Math.abs(cursorX-cursorTargetX)+Math.abs(cursorY-cursorTargetY)>.1) startLoop();
}
function startLoop(){if(!frame&&!document.hidden)frame=requestAnimationFrame(tick);}
function mediaReady(media,timeout=6000) {
  return new Promise(resolve => {
    if(media.readyState>=2) return resolve(true);
    let timer;const finish=ok=>{clearTimeout(timer);media.removeEventListener('loadeddata',yes);media.removeEventListener('error',no);resolve(ok);};
    const yes=()=>finish(true),no=()=>finish(false);
    media.addEventListener('loadeddata',yes,{once:true});media.addEventListener('error',no,{once:true});timer=setTimeout(no,timeout);
  });
}
function stopVideo(video) { if(!video)return;video.pause();video.removeAttribute('src');video.load(); }
async function loadScene(entry) {
  const own=++generation; movieReady=false;
  stopVideo(sceneVideo);sceneVideo=null;
  const picture=new Image();picture.src=entry.poster;
  // A stalled image must never hold navigation hostage. Late success still
  // replaces the neutral fallback, but the catalogue is usable immediately.
  await new Promise(resolve=>{
    const timer=setTimeout(resolve,1500);
    picture.decode().catch(()=>{}).finally(()=>{clearTimeout(timer);if(own===generation){sceneImage=picture;draw();}resolve();});
  });
  if(own!==generation)return;
  sceneImage=picture;draw();
  if(!entry.film || paused || booting)return;
  const video=document.createElement('video');video.muted=true;video.playsInline=true;video.loop=true;video.preload='auto';video.src=entry.film;
  sceneVideo=video;
  const loaded=await mediaReady(video);
  if(own!==generation){stopVideo(video);return;}
  movieReady=loaded;
  if(loaded&&!paused&&!document.hidden) await video.play().catch(()=>{});
  video.addEventListener('playing',startLoop);
  draw();startLoop();
}
function render() {
  const entry=entries[selected];root.dataset.destination=selected;
  document.querySelector('#destination-title').innerHTML=entry.title;
  document.querySelector('#title-kicker').textContent=entry.kicker;
  document.querySelector('#destination-description').textContent=entry.description;
  document.querySelector('#destination-tags').textContent=entry.tags;
  document.querySelector('#portal-caption').textContent=entry.caption;
  document.querySelector('#destination-number').textContent=`[${entry.number}]`;
  portal.href=entry.href;portal.setAttribute('aria-label',`Enter ${entry.title.replace('<br>',' ')}`);
  const link=document.querySelector('#destination-enter');link.href=entry.href;link.setAttribute('aria-label',portal.getAttribute('aria-label'));
  document.querySelectorAll('[data-select]').forEach(el=>{const active=el.dataset.select===selected;el.classList.toggle('active',active);if(active)el.setAttribute('aria-current','true');else el.removeAttribute('aria-current');});
  resize();
}
async function select(id) {
  if(busy||booting||id===selected||!entries[id])return;
  selected=id;
  const url=new URL(location.href);url.searchParams.set('destination',id);history.replaceState(null,'',url);
  render();root.classList.remove('is-switching');void root.offsetWidth;root.classList.add('is-switching');
  await loadScene(entries[selected]);
}
async function enter(event) {
  if(event.metaKey||event.ctrlKey||event.shiftKey||event.altKey||event.button>0)return;
  if(!ctx||reduced.matches)return; // Keep native navigation and all modified clicks.
  event.preventDefault();if(busy||booting)return;
  busy=true;root.classList.add('is-travelling');targetX=targetY=0;
  storageWrite('flittle-catalogue-seen','true');
  await animate(v=>expansion=v,780);
  location.assign(entries[selected].href);
}
function motionState(){motionButton.setAttribute('aria-pressed',String(paused));motionButton.setAttribute('aria-label',paused?'Play background motion':'Pause background motion');motionButton.firstElementChild.textContent=paused?'▷':'Ⅱ';}
async function playBackground(){if(paused||document.hidden)return;if(!bg.getAttribute('src'))bg.src='/assets/portal/mars.mp4';if(await mediaReady(bg)){if(paused||document.hidden)return;await bg.play().then(()=>bg.classList.add('is-playing')).catch(()=>{});}}
motionButton.addEventListener('click',()=>{paused=!paused;motionState();if(paused){bg.pause();sceneVideo?.pause();draw();}else{playBackground();if(sceneVideo)sceneVideo.play().catch(()=>{});else loadScene(entries[selected]);startLoop();}});
document.querySelectorAll('[data-select]').forEach(el=>el.addEventListener('click',e=>{if(e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;e.preventDefault();select(el.dataset.select);}));
portal.addEventListener('click',enter);document.querySelector('#destination-enter').addEventListener('click',enter);
document.querySelector('.destination-list').addEventListener('keydown',e=>{const keys=['ArrowDown','ArrowRight','ArrowUp','ArrowLeft','Home','End'];if(!keys.includes(e.key))return;e.preventDefault();const ids=Object.keys(entries);let i=ids.indexOf(selected);i=e.key==='Home'?0:e.key==='End'?ids.length-1:(i+(['ArrowDown','ArrowRight'].includes(e.key)?1:-1)+ids.length)%ids.length;select(ids[i]);document.querySelector(`[data-select="${ids[i]}"]`).focus();});
document.addEventListener('pointermove',e=>{if(!finePointer.matches||e.pointerType==='touch'||reduced.matches)return;document.body.classList.add('cursor-enabled');cursor.classList.add('visible');cursorTargetX=e.clientX;cursorTargetY=e.clientY;if(!busy){targetY=(e.clientX/width-.5)*37.4;targetX=(e.clientY/height-.5)*-33;}startLoop();});
document.documentElement.addEventListener('pointerleave',()=>{targetX=targetY=0;cursor.classList.remove('visible');startLoop();});
portal.addEventListener('pointerenter',()=>cursor.classList.add('is-enter'));portal.addEventListener('pointerleave',()=>cursor.classList.remove('is-enter'));
document.addEventListener('visibilitychange',()=>{if(document.hidden){bg.pause();arrival.pause();sceneVideo?.pause();cancelAnimationFrame(frame);frame=0;}else if(!paused){if(booting)arrival.play().catch(()=>{});else{playBackground();sceneVideo?.play().catch(()=>{});}previous=0;startLoop();}});
reduced.addEventListener('change',()=>{paused=reduced.matches;motionState();if(paused){bg.pause();arrival.pause();sceneVideo?.pause();rotX=rotY=targetX=targetY=0;if(animation){const done=animation;animation=null;done.set(1);done.resolve();}draw();}else{playBackground();loadScene(entries[selected]);startLoop();}});
addEventListener('resize',resize);new ResizeObserver(resize).observe(root);
addEventListener('pageshow',e=>{if(e.persisted){busy=false;expansion=0;root.classList.remove('is-travelling');if(!paused){playBackground();sceneVideo?.play().catch(()=>{});}resize();startLoop();}});
async function boot() {
  render();motionState();
  const firstVisit=!storageRead('flittle-catalogue-seen')&&!new URL(location.href).searchParams.has('destination');
  if(firstVisit&&!reduced.matches&&!navigator.connection?.saveData){
    root.classList.add('is-arriving');document.querySelector('.arrival').classList.add('is-active');
    document.querySelectorAll('.chrome').forEach(el=>el.inert=true);
    status.textContent='Entering the catalogue…';
    arrival.src='/assets/portal/arrival.mp4';
    const [,ready]=await Promise.all([loadScene(entries[selected]),mediaReady(arrival,2200)]);
    if(ready){arrival.playbackRate=Math.min(3,Math.max(.25,arrival.duration/2.6));await new Promise(resolve=>{const timer=setTimeout(resolve,3100);arrival.addEventListener('ended',()=>{clearTimeout(timer);resolve();},{once:true});arrival.play().catch(()=>{clearTimeout(timer);resolve();});});}
  } else await loadScene(entries[selected]);
  booting=false;root.classList.remove('is-arriving');document.querySelector('.arrival').classList.remove('is-active');
  document.querySelectorAll('.chrome').forEach(el=>el.inert=false);status.textContent='';
  storageWrite('flittle-catalogue-seen','true');
  setTimeout(()=>stopVideo(arrival),700);
  document.documentElement.dataset.pageReady='true';
  await waitFrame();resize();
  animate(v=>maskScale=v,850);
  if(!paused){playBackground();loadScene(entries[selected]);startLoop();}
}
boot().catch(()=>{booting=false;maskScale=1;root.classList.remove('is-arriving');document.querySelector('.arrival').classList.remove('is-active');document.querySelectorAll('.chrome').forEach(el=>el.inert=false);status.textContent='';document.documentElement.dataset.pageReady='true';draw();});
