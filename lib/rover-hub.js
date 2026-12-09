import { paintRobot, createRoverDriver } from './rover-driver.js';

const sheet = file => `https://images.higgs.ai/?default=1&output=webp&url=${encodeURIComponent('https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/'+file)}`;
const ROBOT = sheet('hf_20261119_114219_da7f3bc1-706d-4ffb-b8e0-c0a2f6b40c76.png')+'&w=2240&q=85';
const FOLDERS = sheet('hf_20261119_114224_7032252c-8d7d-4220-a222-70699b1e8d9f.png')+'&w=2048&q=85';
const cells = [[232,301,619,509],[1197,301,620,509],[232,1189,619,507],[1197,1189,620,507]];
const root = document.documentElement, stage = document.querySelector('#hub');
const robot = document.querySelector('.rover'), loaderRobot = document.querySelector('.loader-rover');
const loader = document.querySelector('#loader'), status = document.querySelector('[data-status]');
const reduced = matchMedia('(prefers-reduced-motion:reduce)');
const folderElements = [...document.querySelectorAll('[data-folder]')];
const folders = folderElements.map(element=>({element,art:element.querySelector('.art'),fill:element.querySelector('.folder-fill'),id:element.dataset.folder}));
let driver, navigating = false, available = false, spinTimer = 0, clickTimer = 0, generation = 0;
let robotReady = false, foldersReady = false;
const wait = ms=>new Promise(resolve=>setTimeout(resolve,ms));
const names = Object.fromEntries(folderElements.map(el=>[el.dataset.folder,el.innerText.replace(/\s+/g,' ').trim()]));
loaderRobot.append(robot.querySelector('svg').cloneNode(true));

function paintFolder(element,cell,width) {
  const [x,y,w] = cell, scale = width/w;
  element.style.backgroundImage=`url("${FOLDERS}")`;
  element.style.backgroundSize=`${2048*scale}px ${2048*scale}px`;
  element.style.backgroundPosition=`${-x*scale}px ${-y*scale}px`;
}
function layout() {
  robot.style.height='var(--robot-height)';
  paintRobot(robot,{height:robot.getBoundingClientRect().height,direction:robot.dataset.direction||'S',sheetUrl:ROBOT});
  for(const el of folderElements){const width=el.querySelector('.art').clientWidth;paintFolder(el.querySelector('.folder-sprite'),cells[+el.dataset.color],width);paintFolder(el.querySelector('.folder-fill'),cells[3],width);}
  const height=Math.min(innerHeight*.38,300);
  paintRobot(loaderRobot,{height,direction:loaderRobot.dataset.direction||'S',sheetUrl:ROBOT});
  driver?.resize();
}
function go(id,immediate=false) {
  if(navigating)return;
  const element=folderElements.find(el=>el.dataset.folder===id);if(!element)return;
  navigating=true;driver.stop();
  element.classList.add('is-entering');
  status.textContent=`Opening ${names[id]}`;
  const url=new URL(location.href);url.searchParams.set('destination',id);history.replaceState(null,'',url);
  // The parking driver has already played the reference 300ms fill/hold.
  if(immediate||reduced.matches)location.assign(element.href);
  else clickTimer=setTimeout(()=>location.assign(element.href),300);
}
driver=createRoverDriver({stage,robot,folders,reducedMotion:reduced,onEnter:id=>go(id,true)});
folderElements.forEach(el=>el.addEventListener('click',event=>{
  if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey||event.button>0)return;
  event.preventDefault();go(el.dataset.folder);
}));

function showHub() {
  if(available)return;
  available=true;loader.hidden=true;stage.inert=false;
  clearInterval(spinTimer);spinTimer=0;
  layout();driver.start();
  root.dataset.pageReady='true';
  status.textContent='Flittle catalogue ready. Drive with WASD or arrow keys, or select a folder.';
  const selected=new URL(location.href).searchParams.get('destination');
  if(selected&&folderElements.some(el=>el.dataset.folder===selected)){
    // Native Back and Catalogue links land in a consistent, useful focus position.
    const el=folderElements.find(item=>item.dataset.folder===selected);el.focus({preventScroll:true});
  }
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
addEventListener('pagehide',()=>{driver.stop();clearInterval(spinTimer);clearTimeout(clickTimer);});
addEventListener('pageshow',event=>{
  if(!event.persisted)return;
  navigating=false;folderElements.forEach(el=>el.classList.remove('is-entering'));driver.reset();if(available)driver.start();else spin();
});
