import assert from 'node:assert/strict';
import { inscriptionAreas } from '../lib/rover-room.js';
import { createTiles } from '../lib/rover-tiles.js';

// Exercise the actual projection and canvas commands without a browser or timers.
const events={}, fills=[];
let frame, path, strokes=0;
globalThis.devicePixelRatio=1;
globalThis.performance={now:()=>0};
globalThis.requestAnimationFrame=callback=>{ frame=callback; return 1; };
globalThis.cancelAnimationFrame=()=>{ frame=null; };
const ctx={
  setTransform(){}, clearRect(){}, closePath(){},
  beginPath(){ path=[]; }, lineTo(x,y){ path.push([x,y]); },
  createRadialGradient(){ return {glow:true,addColorStop(){}}; },
  fill(){ fills.push({path,glow:this.fillStyle.glow}); },
  stroke(){ strokes++; },
};
const reduced={matches:false};
const bounds={left:12,top:-540};
const words={getBoundingClientRect:()=>({left:290+bounds.left,top:530+bounds.top,width:549,height:327})};
const sign={getBoundingClientRect:()=>({left:440+bounds.left,top:1170+bounds.top,width:120,height:42})};
const stage={
  clientWidth:1000,clientHeight:1800,getBoundingClientRect:()=>bounds,
  addEventListener(type,handler){ events[type]=handler; },
  querySelector:selector=>selector==='.floor-words'?words:sign,
};
const {reserved}=inscriptionAreas(stage,bounds,12);
assert(reserved(640,740,645,745),'the third phrase also stays clear');
assert(!reserved(450,1230,550,1290),'the neighbouring tile clears the sign while flat');
assert(reserved(450,1209,550,1290),'the same tile could overlap the sign when raised');
const tiles=createTiles({stage,canvas:{getContext:()=>ctx},reduced});
tiles.layout({dx:50,dy:30,rise:48,origin:-30,blocked:new Set(),reserved});
function pulse(x,y,kind='pointerdown') {
  tiles.reset();
  fills.length=strokes=0;
  if(kind==='drive') tiles.step({x,y:y-36,radius:20,vx:50,vy:0});
  else events[kind]({type:kind,isPrimary:true,clientX:x+bounds.left,clientY:y+bounds.top,
    target:{closest:selector=>selector.includes(':not(.floor-direction)') ? null : sign}});
  // Sample the centre before the wave reaches adjacent cells.
  frame?.(performance.now()+24);
}
for(const [y,kind] of [[600,'pointermove'],[720,'drive'],[1200,'pointerdown'],[1260,'pointerdown']]) {
  pulse(500,y,kind);
  assert.equal(strokes,0,'no outlines under letters or adjacent lifted edges');
  assert.equal(fills.length,1,'only light, no raised sides or star');
  assert(fills[0].glow);
  assert.deepEqual(fills[0].path,[[500,y-30],[550,y],[500,y+30],[450,y]]);
}
assert(reserved(822,590,826,594),'the final S stays clear');
pulse(900,480);
assert(strokes>=3 && fills.some(f=>f.path.length===8),'open floor retains raised sides and star');
reduced.matches=true;
pulse(500,600);
assert.equal(frame,null,'reduced motion skips ripples');
console.log('Projected lettering, sign, neighbouring tiles, open floor and reduced motion passed.');
