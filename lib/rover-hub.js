import { paintRobot, createRoverDriver } from './rover-driver.js';
import { createRoverProps } from './rover-props.js';

const sheet = file => `https://images.higgs.ai/?default=1&output=webp&url=${encodeURIComponent('https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/'+file)}`;
const ROBOT = sheet('hf_20261119_114219_da7f3bc1-706d-4ffb-b8e0-c0a2f6b40c76.png')+'&w=2240&q=85';
const FOLDERS = sheet('hf_20261119_114224_7032252c-8d7d-4220-a222-70699b1e8d9f.png')+'&w=2048&q=85';
const cells = [[232,301,619,509],[1197,301,620,509],[232,1189,619,507],[1197,1189,620,507]];
const root = document.documentElement, stage = document.querySelector('#hub');
const hero = document.querySelector('#hero'), catalogue = document.querySelector('#catalogue');
const robot = document.querySelector('.rover'), loaderRobot = document.querySelector('.loader-rover');
const loader = document.querySelector('#loader'), status = document.querySelector('[data-status]');
const reduced = matchMedia('(prefers-reduced-motion:reduce)');
const folderElements = [...document.querySelectorAll('[data-folder]')];
const folders = folderElements.map(element=>({element,art:element.querySelector('.art'),fill:element.querySelector('.folder-fill'),id:element.dataset.folder}));
let driver, navigating = false, available = false, spinTimer = 0, generation = 0, toastTimer = 0;
let robotReady = false, foldersReady = false;
const wait = ms=>new Promise(resolve=>setTimeout(resolve,ms));
const names = Object.fromEntries(folderElements.map(el=>[el.dataset.folder,el.querySelector('.folder-label').innerText.replace(/\s+/g,' ').trim()]));
loaderRobot.append(robot.querySelector('svg').cloneNode(true));
const props = createRoverProps({stage,hero,elements:[...document.querySelectorAll('[data-crate]')],reducedMotion:reduced,onDiscover(text,count){
  const toast = document.querySelector('.discovery-toast');
  toast.querySelector('[data-discovery-text]').textContent = text;
  toast.querySelector('[data-discovery-count]').textContent = `${count} / 4 LITTLE DISCOVERIES`;
  toast.hidden = false;
  clearTimeout(toastTimer);toastTimer=setTimeout(()=>toast.hidden=true,3200);
}});

function paintFolder(element,cell,width) {
  const [x,y,w] = cell, scale = width/w;
  element.style.backgroundImage=`url("${FOLDERS}")`;
  element.style.backgroundSize=`${2048*scale}px ${2048*scale}px`;
  element.style.backgroundPosition=`${-x*scale}px ${-y*scale}px`;
}
function layout() {
  robot.style.height='var(--robot-height)';
  paintRobot(robot,{height:robot.offsetHeight,direction:robot.dataset.direction||'S',sheetUrl:ROBOT});
  for(const el of folderElements){const width=el.querySelector('.art').clientWidth;paintFolder(el.querySelector('.folder-sprite'),cells[+el.dataset.color],width);paintFolder(el.querySelector('.folder-fill'),cells[3],width);}
  const height=Math.min(innerHeight*.38,300);
  paintRobot(loaderRobot,{height,direction:loaderRobot.dataset.direction||'S',sheetUrl:ROBOT});
  props.resize();driver?.resize();
}
function go(id) {
  if(navigating)return;
  const element=folderElements.find(el=>el.dataset.folder===id);if(!element)return;
  navigating=true;
  status.textContent=`Opening ${names[id]}`;
  const url=new URL(location.href);url.searchParams.set('destination',id);history.replaceState(null,'',url);
  // Travel and the visible folder entrance have completed before navigation.
  location.assign(element.href);
}

driver=createRoverDriver({stage,robot,folders,reducedMotion:reduced,onEnter:go,
  onMove({walking,autopilot}) {
    if(walking)root.classList.add('has-driven');
    if(!autopilot)document.querySelector('[data-to-catalogue]').classList.remove('is-travelling');
  },
  onTick:frame=>props.step(frame)
});
folderElements.forEach(el=>el.addEventListener('click',event=>{
  if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey||event.button>0)return;
  if(!available||navigating)return;
  event.preventDefault();
  status.textContent=`On my way to ${names[el.dataset.folder]}.`;
  driver.moveToFolder(el.dataset.folder);
}));
function cataloguePoint(){return {x:stage.clientWidth*.5,y:catalogue.offsetTop+catalogue.clientHeight*.29};}
function alignCatalogue(instant=false){catalogue.scrollIntoView({behavior:instant||reduced.matches?'instant':'smooth',block:'start'});}
function moveToCatalogue(event){
  if(event&&(event.metaKey||event.ctrlKey||event.shiftKey||event.altKey))return;
  event?.preventDefault();if(!available||navigating)return;
  const target=cataloguePoint(),position=driver.getPosition();
  document.querySelector('[data-to-catalogue]').classList.add('is-travelling');
  status.textContent='Follow me. Let’s find the right folder.';
  driver.moveTo({...target,speed:Math.max(520,Math.hypot(target.x-position.x,target.y-position.y)/1.2),onArrive(){
    alignCatalogue();catalogue.focus({preventScroll:true});
    history.replaceState(null,'',`${location.pathname}#catalogue`);
    status.textContent='Choose a folder, or drive over and park on it.';
  }});
}
document.querySelector('[data-to-catalogue]').addEventListener('click',moveToCatalogue);
document.querySelector('[data-to-hero]').addEventListener('click',event=>{
  if(event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
  event.preventDefault();if(!available||navigating)return;
  const target={x:stage.clientWidth*.5,y:hero.clientHeight*.7},position=driver.getPosition();
  driver.moveTo({...target,speed:Math.max(580,Math.hypot(target.x-position.x,target.y-position.y)/1.3),onArrive(){
    hero.scrollIntoView({behavior:reduced.matches?'instant':'smooth'});
    history.replaceState(null,'',location.pathname);
  }});
});
document.querySelector('[data-reset-playground]').addEventListener('click',()=>{
  if(!available||navigating)return;
  props.reset();driver.reset();root.classList.remove('has-driven');
  document.querySelector('.discovery-toast').hidden=true;clearTimeout(toastTimer);
  window.scrollTo({top:0,behavior:reduced.matches?'instant':'smooth'});
  history.replaceState(null,'',location.pathname);
  status.textContent='Playground reset. Bump the boxes to find the little surprises.';
});
let groundStart=null;
stage.addEventListener('pointerdown',event=>{groundStart={x:event.clientX,y:event.clientY};});
stage.addEventListener('click',event=>{
  if(!available||navigating||event.button>0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
  if(event.target.closest('a,button,.hero-copy,.hero-nav,.catalogue-title,.key-hint,.discovery-toast'))return;
  if(groundStart&&Math.hypot(event.clientX-groundStart.x,event.clientY-groundStart.y)>12)return;
  if(window.getSelection()?.toString())return;
  const rect=stage.getBoundingClientRect(),target={x:event.clientX-rect.left,y:event.clientY-rect.top};
  driver.moveTo(target);
  const marker=document.querySelector('.ground-target');
  marker.style.left=`${target.x}px`;marker.style.top=`${target.y}px`;
  marker.classList.remove('is-active');requestAnimationFrame(()=>marker.classList.add('is-active'));
});
document.querySelector('.ground-target').addEventListener('animationend',event=>event.currentTarget.classList.remove('is-active'));
let scrollFrame=0;
function updateSection(){scrollFrame=0;root.classList.toggle('viewing-catalogue',scrollY>catalogue.offsetTop-innerHeight*.45);}
addEventListener('scroll',()=>{if(!scrollFrame)scrollFrame=requestAnimationFrame(updateSection);},{passive:true});
addEventListener('keydown',event=>{if(event.key==='Escape'&&available&&!navigating){driver.stop();driver.start();status.textContent='Stopped. Choose where to go next.';}});
function restoreCatalogue(){
  const selected=new URL(location.href).searchParams.get('destination');
  if((selected&&names[selected])||location.hash==='#catalogue'){
    driver.teleport(cataloguePoint());alignCatalogue(true);
    folderElements.find(el=>el.dataset.folder===selected)?.focus({preventScroll:true});
  }
  updateSection();
}
function showHub() {
  if(available)return;
  available=true;loader.hidden=true;stage.inert=false;
  clearInterval(spinTimer);spinTimer=0;
  layout();driver.start();
  root.dataset.pageReady='true';
  status.textContent='Welcome to Flittle. Drive with WASD or arrow keys, click the ground, or explore the catalogue below.';
  restoreCatalogue();
}

document.querySelector('.loader-skip').addEventListener('click',showHub);

function decodeImage(url,onReady) {
  return new Promise(resolve=>{
    const image=new Image();image.crossOrigin='anonymous';image.src=url;
    let settled=false;
    const finish=ok=>{if(settled)return;settled=true;clearTimeout(timer);resolve(ok);};
    const timer=setTimeout(()=>finish(false),8000);
    image.decode().then(()=>{onReady();finish(true);},()=>finish(false));
  });
}
async function prepare() {
  const own=++generation;let completed=0;
  const bar=document.querySelector('.loader-bar'),fill=bar.firstElementChild,label=document.querySelector('.loader-percent');
  function progress(){if(own!==generation)return;const amount=Math.round(++completed/4*100);bar.setAttribute('aria-valuenow',amount);fill.style.width=`${amount}%`;label.textContent=`${amount}%`;}
  const results=await Promise.all([
    decodeImage(ROBOT,()=>{robotReady=true;root.classList.add('robot-art-ready');document.querySelector('.asset-notice').hidden=robotReady&&foldersReady;}),
    decodeImage(FOLDERS,()=>{foldersReady=true;root.classList.add('folder-art-ready');document.querySelector('.asset-notice').hidden=robotReady&&foldersReady;}),
    Promise.race([document.fonts.load('12px "Press Start 2P"').then(()=>true,()=>false),wait(4000).then(()=>false)]),
    Promise.race([document.fonts.load('12px Inter').then(()=>true,()=>false),wait(4000).then(()=>false)])
  ].map(job=>job.then(ok=>{progress();return ok;})));
  if(own!==generation)return;
  document.querySelector('.asset-notice').hidden=robotReady&&foldersReady;
  if(!available&&!reduced.matches)await wait(250);
  showHub();
}
document.querySelector('[data-retry-art]').addEventListener('click',()=>prepare());
function spin() {
  clearInterval(spinTimer);spinTimer=0;
  if(loader.hidden||document.hidden||reduced.matches)return;
  const poses=['S','SE','E','NE','N','NW','W','SW'];let step=0;
  spinTimer=setInterval(()=>paintRobot(loaderRobot,{height:Math.min(innerHeight*.38,300),direction:poses[step++%8],sheetUrl:ROBOT}),125);
}
layout();
loader.hidden=false;stage.inert=true;
spin();prepare().catch(()=>showHub());
addEventListener('resize',layout,{passive:true});
document.addEventListener('visibilitychange',spin);
reduced.addEventListener('change',spin);
addEventListener('pagehide',()=>{driver.stop();clearInterval(spinTimer);clearTimeout(toastTimer);});
addEventListener('pageshow',event=>{
  if(!event.persisted)return;
  navigating=false;folderElements.forEach(el=>el.classList.remove('is-entering'));driver.reset();if(available){driver.start();restoreCatalogue();}else spin();
});
