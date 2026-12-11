import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { inscriptionAreas } from '../lib/rover-room.js';
import { createTiles } from '../lib/rover-tiles.js';

const lettering=readFileSync(new URL('../assets/rover/floor-words.svg',import.meta.url),'utf8');
const [svgWidth,svgHeight]=lettering.match(/viewBox="0 0 (\d+) (\d+)"/).slice(1).map(Number);
assert.deepEqual([svgWidth,svgHeight],[1026,545]);
const rows=['track-markets','model-audiences','engineer-solutions'].map(id=>{
  const group=lettering.match(new RegExp(`<g id="${id}">([\\s\\S]*?)<\\/g>`));
  assert(group,`floor lettering contains ${id}`);
  return [...group[1].matchAll(/<use href="#(.)" transform="translate\(([\d.]+) ([\d.]+)\)"/g)]
    .map(([,letter,x,y])=>({letter,x:Number(x),y:Number(y)}));
});
assert.equal(rows[2].map(({letter})=>letter).reverse().join(''),'ENGINEERSOLUTIONS');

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
let wordWidth=549;
const words={getBoundingClientRect:()=>({left:290+bounds.left,top:530+bounds.top,
  width:wordWidth,height:wordWidth*svgHeight/svgWidth})};
const sign={getBoundingClientRect:()=>({left:440+bounds.left,top:1170+bounds.top,width:120,height:42})};
const stage={
  clientWidth:1000,clientHeight:1800,getBoundingClientRect:()=>bounds,
  addEventListener(type,handler){ events[type]=handler; },
  querySelector:selector=>selector==='.floor-words'?words:sign,
};
const project=(x,y)=>[290+x*wordWidth/svgWidth,530+y*wordWidth/svgWidth];
for(const width of [280,342,520]) {
  wordWidth=width;
  const {reserved}=inscriptionAreas(stage,bounds,0);
  for(const [rowIndex,row] of rows.entries()) {
    for(const {x,y} of row) {
      const [px,py]=project(x,y-22);
      assert(reserved(px,py,px,py),`row ${rowIndex+1} stays reserved at ${width}px`);
    }
  }
  // The last S extends past the previous wording. Test its upper/right face
  // separately so an outdated row width or 915-unit scale cannot pass.
  const last=rows[2][0];
  const [endX,endY]=project(last.x+20,last.y-18);
  assert(reserved(endX,endY,endX,endY),`Engineer solutions end stays clear at ${width}px`);
  for(const corner of [[25,25],[1000,515]]) {
    const [x,y]=project(...corner);
    assert(!reserved(x,y,x,y),`empty SVG corner stays interactive at ${width}px`);
  }
}
wordWidth=549;
const {reserved}=inscriptionAreas(stage,bounds,12);
const [thirdX,thirdY]=project(238+400-20,520+(-20-400)*.61);
assert(reserved(thirdX,thirdY,thirdX+4,thirdY+4),'the third phrase also stays clear');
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
const [endX,endY]=project(rows[2][0].x+20,rows[2][0].y-18);
assert(reserved(endX,endY,endX+4,endY+4),'the end of Engineer solutions stays clear');
pulse(900,480);
assert(strokes>=3 && fills.some(f=>f.path.length===8),'open floor retains raised sides and star');
reduced.matches=true;
pulse(500,600);
assert.equal(frame,null,'reduced motion skips ripples');
console.log('Engineer solutions geometry at narrow and wide sizes, sign, neighbouring tiles, open floor and reduced motion passed.');
