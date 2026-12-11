import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

// The longer journey changes scroll distance only. Check every video rule,
// including portrait overrides, for an inset or a change to the original crop.
const css=readFileSync(new URL('../synthetic/style.css',import.meta.url),'utf8');
const declarations=selector=>Object.fromEntries(
  [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter(([,selectors])=>selectors.split(',').some(s=>s.trim()===selector))
    .flatMap(([,,body])=>body.split(';').filter(Boolean).map(pair=>pair.split(':').map(s=>s.trim())))
);
assert.equal(declarations('.scroll-video').height,'500svh');
const film=declarations('.scroll-video video');
assert.equal(film.position,'sticky');
assert.equal(film.top,'0');
assert.equal(film.width,'100%');
assert.equal(film.height,'100svh');
assert.equal(film['object-fit'],'cover');
assert.equal(film['object-position'] ?? 'center','center');
assert(!film['mask-image'] && !film.transform);

// The Back link, first chapter and scroll cue share one safe edge on all screens.
assert.equal(declarations(':root')['--page-left'],'max(env(safe-area-inset-left,0px),clamp(20px,2vw,36px))');
assert.match(declarations('.navbar').padding,/var\(--page-left\)$/);
assert.equal(declarations('.journey-meta').left,'var(--page-left)');
for (const selector of ['.section-content--1 .content','.section-content .content']) {
  assert.equal(declarations(selector)['padding-left'],'var(--page-left)');
}
assert.equal(declarations('.btn--primary').background,'white');
assert.equal(declarations('.btn--primary').color,'black');
assert(!declarations('.content .btn')['background-color'],'the outline treatment must not darken primary buttons');
for(const state of ['hover','focus-visible']){
  const button=declarations('.btn--primary:'+state);
  assert.equal(button.background,'#dcefff');
  assert.equal(button.color,'#10141b');
}

// Exercise the actual scroll controller without a network or video decoder.
const element=()=>Object.assign(new EventTarget(),{
  dataset:{},style:{setProperty(){}},classList:{toggle(){}},setAttribute(){},removeAttribute(){},
});
const nodes=new Map();
const get=key=>{
  if(!nodes.has(key)) nodes.set(key,element());
  return nodes.get(key);
};
const panels=[element(),element(),element()];
const doc=Object.assign(element(),{
  documentElement:element(),body:element(),hidden:false,querySelector:get,
  querySelectorAll:key=>key==='[data-section]'?panels:[],
});
const video=Object.assign(get('#scrollVideo'),{readyState:0,duration:7.58,currentTime:0,pause(){},load(){}});
Object.assign(get('.scroll-video'),{offsetTop:0,offsetHeight:5000});
const reduced=Object.assign(element(),{matches:false});
const events=element();
let frame;
const env={
  document:doc,innerHeight:1000,innerWidth:1200,scrollY:0,matchMedia:()=>reduced,
  addEventListener:events.addEventListener.bind(events),dispatchEvent:events.dispatchEvent.bind(events),
  CustomEvent,requestAnimationFrame:fn=>{frame=fn;return 1},cancelAnimationFrame:()=>{frame=null},
  setTimeout:()=>1,clearTimeout(){},
};
env.window=env;
vm.runInNewContext(readFileSync(new URL('../synthetic/main.js',import.meta.url),'utf8'),env);
let now=0;
const tick=()=>{const run=frame;frame=null;run?.(now+=1000/60)};
const settle=()=>{
  for(let i=0;frame && i<180;i++) tick();
  assert(!frame,'animation stops once the scroll position settles');
};
const scroll=y=>{env.scrollY=y;events.dispatchEvent(new Event('scroll'));tick()};
assert.equal(doc.documentElement.dataset.pageReady,'true');
scroll(2000);
assert.equal(panels[1].inert,false);
assert.equal(video.currentTime,0);
video.readyState=2;
video.dispatchEvent(new Event('loadeddata'));tick();
assert.equal(video.currentTime,3.75);
scroll(2300);
assert(video.currentTime>3.75 && video.currentTime<4.31,'wheel movement eases into the next frame');
scroll(1600);
settle();
assert.equal(video.currentTime,3,'reversing scroll reaches the requested frame');
video.seeking=true;
scroll(300);scroll(900);scroll(4000);
settle();
assert.equal(video.currentTime,3);
video.seeking=false;
video.dispatchEvent(new Event('seeked'));tick();
assert.equal(video.currentTime,7.5);
assert.equal(panels[2].inert,false);
scroll(0);
const seen=new Set();
while(frame){tick();seen.add(env.__flittleSynthetic.state().sectionIndex)}
assert.deepEqual([...seen],[2,1,0],'a fast flick still shows the middle chapter');
reduced.matches=true;
scroll(1600);
assert.equal(video.currentTime,Math.round(.38*7.5*24)/24);
scroll(0);
assert.equal(video.currentTime,0);
video.error=true;
video.dispatchEvent(new Event('error'));
assert.equal(get('[data-retry]').hidden,false);

// A warm media cache invokes metadata/firstFrame synchronously during module
// initialization. Exercise that path as well as the cold poster-only path,
// including a restored chapter position while the shared entrance is active.
for (const readyState of [0,1,2]) for (const scrollY of [0,2000]) {
  const startupNodes=new Map();
  const query=key=>{
    if(!startupNodes.has(key))startupNodes.set(key,element());
    return startupNodes.get(key);
  };
  const startupPanels=[element(),element(),element()];
  const startupDocument=Object.assign(element(),{
    documentElement:element(),body:element(),hidden:false,querySelector:query,
    querySelectorAll:key=>key==='[data-section]'?startupPanels:[],
  });
  const startupVideo=Object.assign(query('#scrollVideo'),{
    readyState,duration:7.58,currentTime:0,paused:true,
    pause(){this.paused=true},load(){},
  });
  Object.assign(query('.scroll-video'),{offsetTop:0,offsetHeight:5000});
  const startupEvents=element();
  let startupFrame,readyEvents=0;
  startupEvents.addEventListener('flittle:destination-ready',()=>readyEvents++);
  const startup={
    document:startupDocument,innerHeight:1000,innerWidth:1200,scrollY,
    matchMedia:()=>Object.assign(element(),{matches:false}),
    addEventListener:startupEvents.addEventListener.bind(startupEvents),
    dispatchEvent:startupEvents.dispatchEvent.bind(startupEvents),CustomEvent,
    requestAnimationFrame:fn=>{startupFrame=fn;return 1},
    cancelAnimationFrame:()=>{startupFrame=null},setTimeout:()=>1,clearTimeout(){},
    __flittleEntry:{view:'synthetic',phase:'assembling'},
  };
  startup.window=startup;
  vm.runInNewContext(readFileSync(new URL('../synthetic/main.js',import.meta.url),'utf8'),startup);
  assert.equal(startupDocument.documentElement.dataset.pageReady,'true');
  assert.equal(readyEvents,1);
  assert.equal(startup.__flittleSynthetic.state().sectionIndex,scrollY?1:0);
  assert.equal(startup.__flittleSynthetic.state().mediaReady,readyState>=2);
  assert.equal(startup.__flittleEntry.phase,'assembling','media startup must not cancel the entrance');
  startupFrame?.(0);
  assert.equal(startupVideo.currentTime,readyState>=2&&scrollY?3.75:0);
}
for(const size of ['mobile','desktop']){
  const data=readFileSync(new URL('../assets/synthetic/scroll-'+size+'.mp4',import.meta.url));
  assert(data.indexOf('moov')>0 && data.indexOf('moov')<data.indexOf('mdat'));
  const pos=data.indexOf('stss');
  assert(pos>0);
  const count=data.readUInt32BE(pos+8);
  assert(count>=30);
  for(let i=1;i<count;i++) assert(data.readUInt32BE(pos+12+i*4)-data.readUInt32BE(pos+8+i*4)<=6);
}
console.log('Passed cold/cached startup, framing, scroll distance, easing, reversal, chapter visibility, seek coalescing, reduced motion, failure, fast-start and keyframe checks.');
