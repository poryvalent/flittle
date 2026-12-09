import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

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
Object.assign(get('.scroll-video'),{offsetTop:0,offsetHeight:3700});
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
const tick=()=>{const run=frame;frame=null;run?.()};
const scroll=y=>{env.scrollY=y;events.dispatchEvent(new Event('scroll'));tick()};
assert.equal(doc.documentElement.dataset.pageReady,'true');
scroll(1350);
assert.equal(panels[1].inert,false);
assert.equal(video.currentTime,0);
video.readyState=2;
video.dispatchEvent(new Event('loadeddata'));tick();
assert.equal(video.currentTime,3.75);
video.seeking=true;
scroll(300);scroll(900);scroll(2700);
assert.equal(video.currentTime,3.75);
video.seeking=false;
video.dispatchEvent(new Event('seeked'));tick();
assert.equal(video.currentTime,7.5);
assert.equal(panels[2].inert,false);
reduced.matches=true;
scroll(1200);
assert.equal(video.currentTime,Math.round(.38*7.5*24)/24);
scroll(0);
assert.equal(video.currentTime,0);
video.error=true;
video.dispatchEvent(new Event('error'));
assert.equal(get('[data-retry]').hidden,false);
for(const size of ['mobile','desktop']){
  const data=readFileSync(new URL('../assets/synthetic/scroll-'+size+'.mp4',import.meta.url));
  assert(data.indexOf('moov')>0 && data.indexOf('moov')<data.indexOf('mdat'));
  const pos=data.indexOf('stss');
  assert(pos>0);
  const count=data.readUInt32BE(pos+8);
  assert(count>=30);
  for(let i=1;i<count;i++) assert(data.readUInt32BE(pos+12+i*4)-data.readUInt32BE(pos+8+i*4)<=6);
}
console.log('Passed chapter, seek coalescing, reduced motion, failure, fast-start and keyframe checks.');
