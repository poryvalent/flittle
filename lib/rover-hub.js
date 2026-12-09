import { paintRobot, createRoverDriver } from './rover-driver.js';
import { createWordmarkPhysics } from './rover-wordmark.js';
import { createRoverBoot } from './rover-boot.js';
import { drawPlayground } from './rover-room.js';
import { animateCatalogue } from './rover-catalogue.js';

const ROBOT = '/assets/rover/robot.webp';
const root = document.documentElement, stage = document.querySelector('#hub');
const hero = document.querySelector('#hero'), catalogue = document.querySelector('#catalogue');
const room = drawPlayground(stage.querySelector('.playground-room'));
const robot = document.querySelector('.rover');
const loader = document.querySelector('#loader'), status = document.querySelector('[data-status]');
const reduced = matchMedia('(prefers-reduced-motion:reduce)');
animateCatalogue(catalogue.querySelector('.catalogue-blocks'), reduced);
const folderElements = [...document.querySelectorAll('[data-folder]')];
const folders = folderElements.map(element=>({element,art:element.querySelector('.art'),fill:element.querySelector('.folder-fill'),id:element.dataset.folder}));
let driver, boot, navigating = false, available = false, generation = 0;
let robotReady = false;
const wait = ms=>new Promise(resolve=>setTimeout(resolve,ms));
const names = Object.fromEntries(folderElements.map(el=>[el.dataset.folder,el.querySelector('.folder-label').innerText.replace(/\s+/g,' ').trim()]));
const wordmark = createWordmarkPhysics({stage,element:document.querySelector('#hub-title'),parts:document.querySelectorAll('[data-wordmark-part]'),reducedMotion:reduced,onWake:()=>driver?.requestFrame()});
function layout() {
  robot.style.height='var(--robot-height)';
  paintRobot(robot,{height:robot.offsetHeight,direction:robot.dataset.direction||'S',sheetUrl:ROBOT});
  wordmark.resize();driver?.resize();boot?.resize();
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
  onTick:frame=>{
    room?.step(frame);
    return wordmark.step(frame);
  }
});
folderElements.forEach(el=>el.addEventListener('click',event=>{
  if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey||event.button>0)return;
  if(!available||navigating)return;
  event.preventDefault();
  status.textContent=`On my way to ${names[el.dataset.folder]}.`;
  driver.moveToFolder(el.dataset.folder);
}));
function cataloguePoint(){
  const sign=catalogue.querySelector('.catalogue-title');
  const clear=sign.offsetTop+sign.offsetHeight+robot.offsetHeight/2+10;
  return {x:stage.clientWidth*.5,y:catalogue.offsetTop+Math.max(catalogue.clientHeight*.29,clear)};
}
function moveToCatalogue(event){
  if(event&&(event.metaKey||event.ctrlKey||event.shiftKey||event.altKey))return;
  event?.preventDefault();if(!available||navigating)return;
  const target=cataloguePoint(),position=driver.getPosition();
  document.querySelector('[data-to-catalogue]').classList.add('is-travelling');
  status.textContent='Follow me. Let’s find the right folder.';
  driver.moveTo({...target,section:'catalogue',speed:Math.max(520,Math.hypot(target.x-position.x,target.y-position.y)/.72),onArrive(){
    catalogue.focus({preventScroll:true});
    history.replaceState(null,'',`${location.pathname}#catalogue`);
    status.textContent='Choose a folder, or drive over and park on it.';
  }});
}
document.querySelector('[data-to-catalogue]').addEventListener('click',moveToCatalogue);
document.querySelector('[data-to-hero]').addEventListener('click',event=>{
  if(event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
  event.preventDefault();if(!available||navigating)return;
  const target=driver.getHomePosition(),position=driver.getPosition();
  driver.moveTo({...target,section:'hero',speed:Math.max(580,Math.hypot(target.x-position.x,target.y-position.y)/.72),onArrive(){
    history.replaceState(null,'',location.pathname);
  }});
});
document.querySelector('[data-reset-playground]').addEventListener('click',()=>{
  if(!available||navigating)return;
  wordmark.reset();room?.reset();driver.reset();root.classList.remove('has-driven');
  window.scrollTo({top:0,behavior:reduced.matches?'instant':'smooth'});
  history.replaceState(null,'',location.pathname);
  status.textContent='Playground reset.';
});
let groundStart=null;
stage.addEventListener('pointerdown',event=>{groundStart={x:event.clientX,y:event.clientY};});
stage.addEventListener('click',event=>{
  if(!available||navigating||event.button>0||event.metaKey||event.ctrlKey||event.altKey)return;
  if(event.target.closest('a,button,.hero-nav,.catalogue-title,.key-hint'))return;
  if(event.target.closest('.hero-copy p'))return;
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
    driver.teleport(cataloguePoint());catalogue.scrollIntoView({behavior:'instant',block:'start'});
    folderElements.find(el=>el.dataset.folder===selected)?.focus({preventScroll:true});
  }
  updateSection();
}
function showHub() {
  if(available)return;
  available=true;loader.hidden=true;stage.inert=false;
  layout();driver.start();
  root.dataset.pageReady='true';
  status.textContent='Drive with WASD or arrows. Hold Shift to sprint. Drive through Flittle and the letters will move aside. Choose a folder in the catalogue to explore.';
  restoreCatalogue();
}

document.querySelector('.loader-skip').addEventListener('click',()=>boot.skip());

function decodeImage(url,onReady) {
  return new Promise(resolve=>{
    const image=new Image();image.src=url;
    let settled=false;
    const finish=ok=>{if(settled)return;settled=true;clearTimeout(timer);resolve(ok);};
    const timer=setTimeout(()=>finish(false),8000);
    image.decode().then(()=>{onReady();finish(true);},()=>finish(false));
  });
}
async function prepare() {
  const own=++generation;let completed=0;
  function progress(){if(own!==generation)return;boot.setProgress(++completed/4*100);}
  await Promise.all([
    decodeImage(ROBOT,()=>{robotReady=true;root.classList.add('robot-art-ready');document.querySelector('.asset-notice').hidden=robotReady;}),
    decodeImage('/assets/mascot.svg',()=>{}),
    Promise.race([document.fonts.load('12px "Press Start 2P"').then(()=>true,()=>false),wait(4000).then(()=>false)]),
    Promise.race([document.fonts.load('12px Inter').then(()=>true,()=>false),wait(4000).then(()=>false)])
  ].map(job=>job.then(ok=>{progress();return ok;})));
  if(own!==generation)return;
  document.querySelector('.asset-notice').hidden=robotReady;
  boot.complete();
}
document.querySelector('[data-retry-art]').addEventListener('click',()=>prepare());
layout();
stage.inert=true;
boot=createRoverBoot({overlay:loader,robot,sheetUrl:ROBOT,paintRobot,reducedMotion:reduced,onComplete:showHub});
root.classList.remove('awaiting-assembly');
// Only direct catalogue returns bypass the opening. Fast loads still assemble.
const destination=new URLSearchParams(location.search).get('destination');
if (location.hash==='#catalogue' || Object.hasOwn(names,destination)) boot.skip();
prepare().catch(()=>boot.complete());
addEventListener('resize',layout,{passive:true});
addEventListener('pagehide',driver.stop);
addEventListener('pageshow',event=>{
  if(!event.persisted)return;
  navigating=false;folderElements.forEach(el=>el.classList.remove('is-entering'));driver.reset();if(available){driver.start();restoreCatalogue();}
});
